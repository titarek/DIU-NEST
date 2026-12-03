import React from 'react';
import StudentProfileManager from '../../../components/specific/StudentProfileManager';

export default function StudentProfilePage({ onProfileUpdated }) {
  return <StudentProfileManager onProfileUpdated={onProfileUpdated} />;
}
