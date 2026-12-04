import React from 'react';
import CycleManagementPanel from '../../../components/specific/CycleManagementPanel';

export default function AdminCyclesPage({
  cycles,
  halls,
  onRunAllocation,
  onPublishMerit,
  onCyclesChanged
}) {
  return (
    <CycleManagementPanel
      cycles={cycles}
      halls={halls}
      onRunAllocation={onRunAllocation}
      onPublishMerit={onPublishMerit}
      onCyclesChanged={onCyclesChanged}
    />
  );
}
