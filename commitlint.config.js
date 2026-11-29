module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [1, 'always', ['mobile', 'api', 'dashboard', 'admin', 'contracts', 'domain', 'infra', 'docs', 'ci', 'deps', 'repo']],
  },
};
