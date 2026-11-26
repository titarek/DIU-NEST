import React from 'react';

export default function StatCard({
  label,
  title,
  value,
  subtext,
  subtitle,
  icon: Icon,
  variant,
  color,
  trend
}) {
  const resolvedVariant = color || variant || 'primary';
  const resolvedLabel = title ?? label;
  const resolvedSubtext = subtitle ?? subtext;

  const iconBg =
    resolvedVariant === 'primary'
      ? 'var(--diu-primary-subtle)'
      : resolvedVariant === 'navy'
        ? 'var(--diu-surface-alt)'
        : `var(--diu-${resolvedVariant}-subtle)`;

  const iconColor = `var(--diu-${resolvedVariant})`;

  return (
    <div className={`stat-card stat-${resolvedVariant}`}>
      <div className="stat-content">
        <span className="stat-label">{resolvedLabel}</span>
        <span className="stat-value">{value}</span>
        {resolvedSubtext && <span className="stat-subtext">{resolvedSubtext}</span>}
        {trend && <span className="stat-subtext">{trend}</span>}
      </div>
      {Icon && (
        <div
          className="stat-icon"
          style={{
            backgroundColor: iconBg,
            color: iconColor,
            border: '1px solid rgba(15, 23, 42, 0.05)'
          }}
        >
          <Icon size={20} strokeWidth={2} />
        </div>
      )}
    </div>
  );
}

