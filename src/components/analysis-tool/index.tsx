<div
                            className='masiai-dc-grid'
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(68px, 1fr))',
                                gap: '12px',
                                justifyItems: 'center',
                            }}
                        >
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit => {
                                const isMost = stats.maxDigit === digit && stats.total > 0;
                                const isLeast = stats.minDigit === digit && stats.total > 0;
                                const isSecondMost =
                                    stats.secondMaxDigit === digit && !isMost && !isLeast && stats.total > 0;
                                const isSecondLeast =
                                    stats.secondMinDigit === digit && !isMost && !isLeast && stats.total > 0;

                                let bg = '#f1f5f9';
                                let textColor = '#0f172a';
                                let border = '2px solid #cbd5e1';

                                if (isMost) {
                                    bg = '#16a34a';
                                    textColor = '#ffffff';
                                    border = '2px solid #15803d';
                                } else if (isLeast) {
                                    bg = '#ef4444';
                                    textColor = '#ffffff';
                                    border = '2px solid #dc2626';
                                } else if (isSecondMost) {
                                    bg = '#0284c7';
                                    textColor = '#ffffff';
                                    border = '2px solid #0369a1';
                                } else if (isSecondLeast) {
                                    bg = '#facc15';
                                    textColor = '#1f2937';
                                    border = '2px solid #eab308';
                                }

                                return (
                                    <div key={digit} style={{ textAlign: 'center' }}>
                                        <button
                                            type='button'
                                            title={`${stats.counts[digit]} of ${stats.total} ticks`}
                                            onClick={() => {
                                                // Tapping/clicking a digit keeps currentDigit intact in stats
                                                // and lets you inspect or trigger custom logic for this digit
                                            }}
                                            style={{
                                                width: '56px',
                                                height: '56px',
                                                borderRadius: '50%',
                                                backgroundColor: bg,
                                                color: textColor,
                                                border,
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s ease',
                                            }}
                                        >
                                            <span style={{ fontSize: '16px', fontWeight: 800, lineHeight: 1.1 }}>
                                                {digit}
                                            </span>
                                            <span style={{ fontSize: '10px', fontWeight: 600, opacity: 0.9 }}>
                                                {stats.percentages[digit].toFixed(1)}%
                                            </span>
                                        </button>
                                    </div>
                                );
                            })}
                        </div>

                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'center',
                                gap: '18px',
                                marginTop: '16px',
                                fontSize: '12px',
                                color: '#64748b',
                                flexWrap: 'wrap',
                            }}
                        >
                            <span>
                                <strong style={{ color: '#16a34a' }}>●</strong> most appearing ({stats.maxDigit})
                            </span>
                            <span>
                                <strong style={{ color: '#0284c7' }}>●</strong> 2nd most appearing (
                                {stats.secondMaxDigit >= 0 ? stats.secondMaxDigit : '-'})
                            </span>
                            <span>
                                <strong style={{ color: '#94a3b8' }}>●</strong> 3rd most appearing (
                                {stats.thirdMaxDigit >= 0 ? stats.thirdMaxDigit : '-'})
                            </span>
                            <span>
                                <strong style={{ color: '#ef4444' }}>●</strong> least appearing ({stats.minDigit})
                            </span>
                            <span>
                                <strong style={{ color: '#facc15' }}>●</strong> 2nd least appearing (
                                {stats.secondMinDigit >= 0 ? stats.secondMinDigit : '-'})
                            </span>
                            <span>
                                Diff (1st–2nd): <strong>{stats.diffCount}</strong> ({stats.diffPct.toFixed(1)}%)
                            </span>
                        </div>
