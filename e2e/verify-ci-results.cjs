'use strict';

const assert = require('node:assert/strict');
const { appendFileSync, readFileSync } = require('node:fs');

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const projects = new Map([
  ['chromium-desktop', { passed: 0, controls: 0, expectedControls: 1 }],
  ['chromium-mobile', { passed: 0, controls: 0, expectedControls: 0 }],
  ['webkit-mobile', { passed: 0, controls: 0, expectedControls: 1 }],
]);

function verifySuite(suite) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      const label = test.projectName + ': ' + spec.title;
      const counts = projects.get(test.projectName);
      assert.ok(counts, 'Unexpected browser project: ' + label);
      assert.equal(test.results.length, 1, 'Expected one result with no retries: ' + label);
      assert.equal(test.status, 'expected', 'Unexpected, flaky, or skipped result: ' + label);
      const [result] = test.results;

      if (spec.file === 'network.spec.cjs' && spec.title.startsWith('negative control:')) {
        assert.equal(test.expectedStatus, 'failed', 'Network control must expect failure: ' + label);
        assert.equal(result.status, 'failed', 'Network control must fail at teardown: ' + label);
        assert.ok(result.attachments.some(({ name }) => name === 'blocked-network'),
          'Network control did not record blocked network activity: ' + label);
        counts.controls++;
      } else {
        assert.equal(test.expectedStatus, 'passed', 'Product tests must expect a pass: ' + label);
        assert.equal(result.status, 'passed', 'Product tests must pass: ' + label);
        counts.passed++;
      }
    }
  }
  for (const child of suite.suites ?? []) verifySuite(child);
}

for (const suite of report.suites) verifySuite(suite);

const summary = ['| Playwright project | Passed | Expected network failures |', '| --- | ---: | ---: |'];
for (const [project, { passed, controls, expectedControls }] of projects) {
  assert.ok(passed > 0, 'No product tests ran for ' + project);
  assert.equal(controls, expectedControls, 'Incorrect number of network controls for ' + project);
  summary.push('| ' + project + ' | ' + passed + ' | ' + controls + ' |');
}
const table = summary.join('\n');
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Playwright results\n\n' + table + '\n\n');
}
