import { spawn } from 'child_process';
import type { ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { env } from '../config/env';

export type EngineErrorCode = 'NOT_CONFIGURED' | 'NOT_FOUND' | 'SPAWN_FAILED' | 'TIMEOUT' | 'CRASHED' | 'BAD_INPUT';

export class EngineError extends Error {
  constructor(
    public code: EngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

/** Điểm theo góc nhìn của bên đang đi. `bestmove` là null khi thế cờ không còn nước đi. */
export interface BestMoveResult {
  bestmove: string | null;
  scoreCp?: number;
  mate?: number;
}

/** Điểm theo góc nhìn quân Trắng: scoreCp > 0 là Trắng hơn; mate > 0 là Trắng chiếu hết sau N nước, mate < 0 là Đen.
 *  mate = 0: bên đi đã bị chiếu hết, `winner` cho biết bên thắng. */
export interface EvaluateResult {
  bestmove?: string | null; // nước tốt nhất (UCI) của bên đang đi; null nếu hết nước đi
  scoreCp?: number;
  mate?: number;
  winner?: 'white' | 'black';
}

interface Score {
  cp?: number;
  mate?: number;
}

const HANDSHAKE_MS = 10_000;
const FEN_RE = /^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+ [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/;
const rankSum = (rank: string) => [...rank].reduce((n, c) => n + (/\d/.test(c) ? Number(c) : 1), 0);

const checkFen = (fen: unknown): string => {
  const f = typeof fen === 'string' ? fen.trim() : '';
  if (!FEN_RE.test(f) || !f.split(' ')[0].split('/').every((r) => rankSum(r) === 8)) {
    throw new EngineError('BAD_INPUT', `FEN không hợp lệ: ${String(fen).slice(0, 80)}`);
  }
  return f;
};

const checkInt = (name: string, value: unknown, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new EngineError('BAD_INPUT', `${name} phải là số nguyên từ ${min} đến ${max}`);
  }
  return value;
};

const readScore = (line: string): Score | undefined => {
  if (!line.startsWith('info ')) return undefined;
  const m = /\bscore (cp|mate) (-?\d+)( lowerbound| upperbound)?/.exec(line);
  if (!m || m[3]) return undefined;
  return m[1] === 'cp' ? { cp: Number(m[2]) } : { mate: Number(m[2]) };
};

export class StockfishEngine {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready = false;
  private skill = 20; // Skill Level mặc định của Stockfish
  private engineName = '';
  private stderrTail = '';
  private pending: { onLine: (line: string) => void; fail: (err: EngineError) => void } | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly enginePath: string = env.STOCKFISH_PATH ?? '') {}

  get pid(): number | undefined {
    return this.child?.pid;
  }

  get name(): string {
    return this.engineName;
  }

  /** Khởi động tiến trình và bắt tay UCI (uci → uciok, isready → readyok). Gọi nhiều lần không sao. */
  init(): Promise<void> {
    return this.run(async () => undefined);
  }

  /** Nước đi tốt nhất trong `movetimeMs`. Điểm theo góc nhìn của bên đang đi. */
  async bestMove(fen: string, opts: { movetimeMs: number; skillLevel?: number; timeoutMs?: number }): Promise<BestMoveResult> {
    const pos = checkFen(fen);
    const movetime = checkInt('movetimeMs', opts.movetimeMs, 1, 60_000);
    const skill = opts.skillLevel === undefined ? 20 : checkInt('skillLevel', opts.skillLevel, 0, 20);
    const timeout = opts.timeoutMs ?? movetime + 5_000;
    const r = await this.run(() => this.search(pos, `go movetime ${movetime}`, skill, timeout));
    return {
      bestmove: r.bestmove,
      ...(r.score?.cp !== undefined && { scoreCp: r.score.cp }),
      ...(r.score?.mate !== undefined && { mate: r.score.mate }),
    };
  }

  /** Đánh giá thế cờ ở độ sâu `depth`, quy về góc nhìn quân Trắng. Luôn chạy ở sức mạnh tối đa. */
  async evaluate(fen: string, opts: { depth: number; timeoutMs?: number }): Promise<EvaluateResult> {
    const pos = checkFen(fen);
    const depth = checkInt('depth', opts.depth, 1, 30);
    const whiteToMove = pos.split(' ')[1] === 'w';
    const r = await this.run(() => this.search(pos, `go depth ${depth}`, 20, opts.timeoutMs ?? 30_000));
    const s = r.score;
    if (s?.mate !== undefined) {
      if (s.mate === 0) return { bestmove: r.bestmove, mate: 0, winner: whiteToMove ? 'black' : 'white' };
      return { bestmove: r.bestmove, mate: whiteToMove ? s.mate : -s.mate };
    }
    if (s?.cp !== undefined) return { bestmove: r.bestmove, scoreCp: whiteToMove ? s.cp : -s.cp };
    return { bestmove: r.bestmove };
  }

  /** Gửi "quit" và đóng tiến trình (chờ các yêu cầu đang xếp hàng xong trước). Sau đó vẫn dùng lại được. */
  close(): Promise<void> {
    return this.enqueue(async () => {
      const child = this.child;
      this.child = null;
      this.ready = false;
      if (!child || child.exitCode !== null) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          child.kill();
          resolve();
        }, 2_000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        child.stdin.write('quit\n');
      });
    });
  }

  // Hàng đợi: mỗi yêu cầu chạy sau khi yêu cầu trước xong (kể cả khi yêu cầu trước lỗi).
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.chain.then(task);
    this.chain = result.catch(() => undefined);
    return result;
  }

  // Chạy một việc trên engine; nếu tiến trình chết giữa chừng thì khởi động lại và thử lại 1 lần.
  private run<T>(job: () => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          await this.ensureReady();
          return await job();
        } catch (err) {
          if (err instanceof EngineError && err.code === 'CRASHED' && attempt === 0) continue;
          throw err;
        }
      }
    });
  }

  private resolvePath(): string {
    const p = this.enginePath.trim();
    if (!p) throw new EngineError('NOT_CONFIGURED', 'Chưa cấu hình STOCKFISH_PATH trong file .env');
    const full = path.resolve(process.cwd(), p);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      throw new EngineError('NOT_FOUND', `Không tìm thấy file Stockfish tại: ${full}. Kiểm tra lại STOCKFISH_PATH trong .env`);
    }
    return full;
  }

  private async ensureReady(): Promise<void> {
    if (this.child && this.ready) return;
    this.kill();

    const file = this.resolvePath();
    const child = spawn(file, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.child = child;
    this.skill = 20;
    this.stderrTail = '';

    child.stdin.on('error', () => undefined); // ghi vào tiến trình đã chết: lỗi sẽ báo qua sự kiện exit
    child.stderr.on('data', (d) => {
      this.stderrTail = (this.stderrTail + d).slice(-300);
    });
    readline.createInterface({ input: child.stdout }).on('line', (raw) => {
      if (this.child === child) this.pending?.onLine(raw.trim());
    });
    child.on('error', (err) =>
      this.onDead(child, new EngineError('SPAWN_FAILED', `Không chạy được Stockfish (${err.message}). Kiểm tra file .exe và quyền chạy: ${file}`)),
    );
    child.on('exit', (code, signal) =>
      this.onDead(child, new EngineError('CRASHED', `Stockfish đã dừng (${code ?? signal})${this.stderrTail ? `: ${this.stderrTail.trim()}` : ''}`)),
    );

    await this.ask(
      ['uci'],
      (line) => {
        if (line.startsWith('id name ')) this.engineName = line.slice(8);
        return line === 'uciok' ? true : undefined;
      },
      HANDSHAKE_MS,
    );
    await this.ask(['isready'], (line) => (line === 'readyok' ? true : undefined), HANDSHAKE_MS);
    this.ready = true;
  }

  private onDead(child: ChildProcessWithoutNullStreams, err: EngineError): void {
    if (this.child !== child) return; // đã bị kill chủ động
    this.child = null;
    this.ready = false;
    this.pending?.fail(err);
  }

  private kill(): void {
    const child = this.child;
    this.child = null;
    this.ready = false;
    if (child) child.kill();
  }

  // Gửi lệnh rồi đọc từng dòng cho tới khi onLine trả về giá trị khác undefined. Quá hạn thì giết tiến trình.
  private ask<T>(commands: string[], onLine: (line: string) => T | undefined, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const child = this.child;
      if (!child) return reject(new EngineError('CRASHED', 'Stockfish chưa chạy'));
      const done = () => {
        clearTimeout(timer);
        this.pending = null;
      };
      const timer = setTimeout(() => {
        done();
        this.kill();
        reject(new EngineError('TIMEOUT', `Stockfish không phản hồi sau ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending = {
        onLine: (line) => {
          const result = onLine(line);
          if (result !== undefined) {
            done();
            resolve(result);
          }
        },
        fail: (err) => {
          done();
          reject(err);
        },
      };
      for (const c of commands) child.stdin.write(`${c}\n`);
    });
  }

  private search(fen: string, go: string, skill: number, timeoutMs: number) {
    const commands: string[] = [];
    if (skill !== this.skill) {
      commands.push(`setoption name Skill Level value ${skill}`);
      this.skill = skill;
    }
    commands.push(`position fen ${fen}`, go);
    let score: Score | undefined;
    return this.ask(
      commands,
      (line) => {
        score = readScore(line) ?? score;
        const m = /^bestmove (\S+)/.exec(line);
        return m ? { bestmove: m[1] === '(none)' ? null : m[1], score } : undefined;
      },
      timeoutMs,
    );
  }
}

export const stockfish = new StockfishEngine();
