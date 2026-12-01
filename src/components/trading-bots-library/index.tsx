import React, { useMemo, useState } from 'react';

export type BotCategory = 'Free Bots' | 'Scalper Bots' | 'SpeedBots' | 'Calculator' | 'Strategies';

export interface TradingBotItem {
    id: string;
    name: string;
    category: BotCategory;
    badge: 'FREE' | 'POPULAR' | 'TOOL';
    rating: string;
    description: string;
    xmlPath: string;
    fileName: string;
}

const DEFAULT_BOTS: TradingBotItem[] = [
    {
        id: 'masiai-flexi-over-under',
        name: 'Masiai Flexi Over/Under Bot',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'Flexible Over/Under digit strategy for synthetic indices. Always test on a Demo account first and use strict stake and stop-loss limits.',
        xmlPath: '/MASIAI_FLEXI_OVER_UNDER_BOT.xml',
        fileName: 'MASIAI_FLEXI_OVER_UNDER_BOT.xml',
    },
];

const CATEGORIES: BotCategory[] = ['Free Bots', 'Scalper Bots', 'SpeedBots', 'Calculator', 'Strategies'];

interface TradingBotsLibraryProps {
    bots?: TradingBotItem[];
    onLoadXml?: (xmlText: string, bot: TradingBotItem) => void;
    onOpenBotBuilder?: () => void;
}

const TradingBotsLibrary: React.FC<TradingBotsLibraryProps> = ({
    bots = DEFAULT_BOTS,
    onLoadXml,
    onOpenBotBuilder,
}) => {
    const [activeCategory, setActiveCategory] = useState<BotCategory>('Free Bots');
    const [searchQuery, setSearchQuery] = useState('');
    const [loadingId, setLoadingId] = useState<string | null>(null);
    const [statusMessage, setStatusMessage] = useState<string>('');

    const filteredBots = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return bots.filter(bot => {
            const matchesCategory = bot.category === activeCategory;
            const matchesQuery =
                !q ||
                bot.name.toLowerCase().includes(q) ||
                bot.description.toLowerCase().includes(q) ||
                bot.category.toLowerCase().includes(q);
            return matchesCategory && matchesQuery;
        });
    }, [bots, activeCategory, searchQuery]);

    const handleLoadBot = async (bot: TradingBotItem) => {
        setLoadingId(bot.id);
        setStatusMessage('');
        try {
            const response = await fetch(bot.xmlPath, { cache: 'no-store' });
            if (!response.ok) {
                throw new Error(`Could not fetch ${bot.xmlPath} (${response.status})`);
            }
            const xmlText = await response.text();

            (window as unknown as Record<string, unknown>).__MASIAI_PENDING_BOT_XML__ = xmlText;

            if (onLoadXml) {
                onLoadXml(xmlText, bot);
            }

            const blob = new Blob([xmlText], { type: 'application/xml' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = bot.fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);

            if (onOpenBotBuilder) {
                onOpenBotBuilder();
            }

            setStatusMessage(
                `Loaded ${bot.name} (${bot.fileName}). Open Bot Builder and use the load/import icon if it does not auto-populate.`
            );
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to load bot XML';
            setStatusMessage(message);
        } finally {
            setLoadingId(null);
        }
    };

    return (
        <section
            aria-label='Trading Bots Library'
            style={{
                padding: '20px',
                maxWidth: '1200px',
                margin: '0 auto',
                fontFamily: 'inherit',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    marginBottom: '16px',
                }}
            >
                {CATEGORIES.map(category => {
                    const isActive = category === activeCategory;
                    return (
                        <button
                            key={category}
                            type='button'
                            onClick={() => setActiveCategory(category)}
                            style={{
                                padding: '8px 16px',
                                borderRadius: '8px',
                                border: isActive ? '1.5px solid #0f766e' : '1px solid #cbd5e1',
                                backgroundColor: isActive ? '#f0fdfa' : '#ffffff',
                                color: isActive ? '#0f766e' : '#334155',
                                fontWeight: isActive ? 700 : 500,
                                cursor: 'pointer',
                            }}
                        >
                            {category}
                        </button>
                    );
                })}
            </div>

            <div style={{ marginBottom: '20px' }}>
                <input
                    type='text'
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder='Search bots...'
                    aria-label='Search bots'
                    style={{
                        width: '100%',
                        maxWidth: '520px',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14px',
                    }}
                />
            </div>

            {statusMessage && (
                <div
                    role='status'
                    style={{
                        marginBottom: '18px',
                        padding: '12px 14px',
                        borderRadius: '8px',
                        backgroundColor: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        color: '#1e3a8a',
                        fontSize: '14px',
                    }}
                >
                    {statusMessage}
                </div>
            )}

            {filteredBots.length === 0 ? (
                <div
                    style={{
                        padding: '32px',
                        borderRadius: '12px',
                        border: '1px dashed #cbd5e1',
                        textAlign: 'center',
                        color: '#64748b',
                    }}
                >
                    No items found in <strong>{activeCategory}</strong>
                    {searchQuery ? ` matching "${searchQuery}"` : ' yet'}. Upload `.xml` files to `public/` and register them in `DEFAULT_BOTS`.
                </div>
            ) : (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                        gap: '18px',
                    }}
                >
                    {filteredBots.map(bot => {
                        const isLoading = loadingId === bot.id;
                        return (
                            <div
                                key={bot.id}
                                style={{
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '14px',
                                    padding: '18px',
                                    backgroundColor: '#ffffff',
                                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'space-between',
                                    gap: '14px',
                                }}
                            >
                                <div>
                                    <div
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            marginBottom: '10px',
                                        }}
                                    >
                                        <span
                                            style={{
                                                fontSize: '11px',
                                                fontWeight: 700,
                                                padding: '3px 9px',
                                                borderRadius: '999px',
                                                backgroundColor: '#dcfce7',
                                                color: '#166534',
                                            }}
                                        >
                                            {bot.badge}
                                        </span>
                                        <span style={{ color: '#f59e0b', fontSize: '14px' }}>{bot.rating}</span>
                                    </div>

                                    <h3 style={{ margin: '0 0 8px', fontSize: '17px', color: '#0f172a' }}>
                                        {bot.name}
                                    </h3>

                                    <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.5, color: '#475569' }}>
                                        {bot.description}
                                    </p>
                                </div>

                                <button
                                    type='button'
                                    disabled={isLoading}
                                    onClick={() => handleLoadBot(bot)}
                                    style={{
                                        width: '100%',
                                        padding: '10px 14px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        backgroundColor: '#0284c7',
                                        color: '#ffffff',
                                        fontWeight: 700,
                                        cursor: isLoading ? 'wait' : 'pointer',
                                    }}
                                >
                                    {isLoading ? 'LOADING BOT...' : 'LOAD FREE BOT'}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default TradingBotsLibrary;
