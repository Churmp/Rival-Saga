(function () {
  'use strict';
  const previousName = 'Electrician';
  const classFields = new Set(['trainerClass', 'className', 'previousClass', 'originalClass',
    'sourceClassName', 'suppressedClassName', 'requiresClass']);

  // Apply the same conversion to active state and nested undo snapshots.
  // Trainer names, IDs and free-text logs belong to the original record.
  function migrate(record) {
    function visit(value) {
      if (!value || typeof value !== 'object') return;
      for (const [field, child] of Object.entries(value)) {
        if (child === previousName && (classFields.has(field) ||
            (field === 'result' && value.sessionId))) value[field] = 'Engineer';
        else if (child && typeof child === 'object') visit(child);
      }
      if (Array.isArray(value.rolls) && (value.classInstanceId || 'previousClass' in value || value.targetPlayerId)) {
        for (const roll of value.rolls) if (roll?.result === previousName) roll.result = 'Engineer';
      }
    }
    visit(record);
    return record;
  }
  const api = { previousName, migrate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.SagaTrainerClassMigration = api;
})();
