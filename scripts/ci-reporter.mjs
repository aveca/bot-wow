export default class {
  onTestEnd(test, result) {
    if (result.status !== 'passed' && result.status !== 'skipped') {
      const err = (result.errors && result.errors[0] && result.errors[0].message || '').replace(/\s+/g,' ').slice(0,350);
      console.log(`::error::E2E-FAIL ${test.titlePath().join(' > ')} :: ${err}`);
    }
  }
}
