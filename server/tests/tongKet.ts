import type { Reporter, TestModule } from 'vitest/node';

/** In tổng số test và tỉ lệ PASS ở cuối (dùng cho báo cáo). */
export default class TongKet implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    let total = 0;
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const m of modules) {
      for (const t of m.children.allTests()) {
        const state = t.result().state;
        if (state === 'skipped') skipped++;
        else {
          total++;
          if (state === 'passed') passed++;
          else failed++;
        }
      }
    }
    const rate = total ? ((passed / total) * 100).toFixed(1) : '0.0';
    console.log(`\n==== TỔNG KẾT: ${total} test, PASS ${passed}, FAIL ${failed}${skipped ? `, bỏ qua ${skipped}` : ''} — tỉ lệ PASS ${rate}% ====\n`);
  }
}
