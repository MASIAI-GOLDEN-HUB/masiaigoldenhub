import React from 'react';

interface DigitDistributionProps {
  counts: number[];
  lastDigit: number;
  selectedDigit?: number;
  onSelectDigit?: (digit: number) => void;
}

export const DigitDistribution: React.FC<DigitDistributionProps> = ({
  counts,
  selectedDigit,
  onSelectDigit,
}) => {
  const safeCounts = counts.length === 10 ? counts : Array(10).fill(100);
  const total = safeCounts.reduce((a, b) => a + b, 0) || 1;
  const sorted = [...safeCounts].sort((a, b) => a - b);

  const minVal = sorted[0];
  const secondMinVal = sorted[1];
  const thirdMaxVal = sorted[sorted.length - 3];
  const secondMaxVal = sorted[sorted.length - 2];
  const maxVal = sorted[sorted.length - 1];

  const diffCount = maxVal - secondMaxVal;
  const diffPct = ((diffCount / total) * 100).toFixed(1);

  const thirdMostDigits = safeCounts
    .map((count, digit) => ({ count, digit }))
    .filter(
      ({ count }) =>
        count === thirdMaxVal && count !== maxVal && count !== secondMaxVal
    )
    .map(({ digit }) => digit);

  const thirdMostLabel =
    thirdMostDigits.length > 0 ? thirdMostDigits.join(', ') : '-';

  return (
    <div style={{ width: '100%', maxWidth: '100%', padding: '8px 4px' }}>
      {/* MASIAI: phones and touch screens - digits 0-4 on row 1, 5-9 on row 2. PC with mouse is unchanged. */}
      <style>{`
        @media (max-width: 768px), (pointer: coarse) and (max-width: 1200px) {
          html body .masiai-digits-grid.masiai-digits-grid {
            display: grid !important;
            grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
            grid-auto-flow: row !important;
            gap: 12px 4px !important;
            justify-items: center !important;
            justify-content: stretch !important;
            width: 100% !important;
            overflow: visible !important;
          }
          html body .masiai-digits-grid.masiai-digits-grid .masiai-digit-cell {
            min-width: 0 !important;
            width: 100% !important;
            max-width: none !important;
            flex: none !important;
            align-items: center !important;
          }
          html body .masiai-digits-grid.masiai-digits-grid .masiai-digit-circle {
            width: 52px !important;
            height: 52px !important;
          }
        }
      `}</style>
      <div className="masiai-digits-grid">
        {safeCounts.map((count, digit) => {
          const pct = ((count / total) * 100).toFixed(1);
          const classes = [
            'masiai-digit-circle',
            count === maxVal ? 'is-high' : '',
            count === minVal ? 'is-low' : '',
            count === secondMinVal && count !== minVal ? 'is-second-low' : '',
            selectedDigit === digit ? 'is-selected' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <div key={digit} className="masiai-digit-cell">
              <button
                type="button"
                className={classes}
                onClick={() => onSelectDigit?.(digit)}
              >
                <span>{digit}</span>
                <span style={{ fontSize: 10, fontWeight: 600 }}>{pct}%</span>
              </button>
              <span style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                {count}
              </span>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '12px',
          marginTop: '10px',
          fontSize: '12px',
          color: '#64748b',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#94a3b8',
              display: 'inline-block',
            }}
          />
          3rd most appearing ({thirdMostLabel})
        </span>
        <span>
          Diff (1st–2nd): <strong>{diffCount}</strong> ({diffPct}%)
        </span>
      </div>
    </div>
  );
};
