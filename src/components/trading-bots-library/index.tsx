import React, { useEffect, useMemo, useState } from 'react';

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
    buttonLabel?: string;
}

/**
 * Add new bots here after placing their `.xml` files inside `public/`.
 */
export const DEFAULT_BOTS: TradingBotItem[] = [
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
        buttonLabel: 'LOAD FREE BOT',
    },
    {
        id: 'masiai-apex',
        name: 'MASIAI_APEX',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'Masiai 2026 2026 Edition - Premium trading bot with cutting-edge 2026 algorithms. Features advanced market analysis and automated execution for maximum profitability.',
        xmlPath: '/MASIAI_APEX.xml',
        fileName: 'MASIAI_APEX.xml',
        buttonLabel: 'LOAD FREE BOT',
    },
    {
        id: 'alpha-version-2026-edition',
        name: 'Alpha Version 2026 Edition',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'Alpha Version 2026 Edition - Premium trading bot with cutting-edge 2026 algorithms. Features advanced market analysis and automated execution for maximum profitability.',
        xmlPath: '/Alpha Version 2026 Edition.xml',
        fileName: 'Alpha Version 2026 Edition.xml',
        buttonLabel: 'LOAD FREE BOT',
    },
    {
        id: 'updated-version-of-candle-mine',
        name: 'Updated Version Of Candle Mine',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'Updated Version Of Candle Mine - Advanced automated trading system designed for consistent profits with intelligent risk management.',
        xmlPath: '/Updated Version Of Candle Mine.xml',
        fileName: 'Updated Version Of Candle Mine.xml',
        buttonLabel: 'LOAD FREE BOT',
    },
    {
        id: 'entry-point-bot-v1',
        name: 'Entry Point Bot V1',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'Entry Point Bot V1 - Smart entry detection system. Identifies optimal trading opportunities with precision timing and risk management.',
        xmlPath: '/Dp Entry point Bot V1.xml',
        fileName: 'Dp Entry point Bot V1.xml',
        buttonLabel: 'LOAD FREE BOT',
    },
    {
        id: 'updated-expert-wager-version-3',
        name: 'Updated Expert Wager Version 3',
        category: 'Free Bots',
        badge: 'FREE',
        rating: '★★★★★',
        description:
            'This bot trades rise/fall markets, even/odd, matches/differ, and over/under.',
        xmlPath: '/Updated Expert Wager Version 3.xml',
        fileName: 'Updated Expert Wager Version 3.xml',
        buttonLabel: 'LOAD FREE BOT',
    },
];

const CATEGORIES: BotCategory[] = ['Free Bots', 'Scalper Bots', 'SpeedBots', 'Calculator', 'Strategies'];

interface TradingBotsLibraryProps {
    bots?: TradingBotItem[];
    onLoadXml?: (xmlText: string, bot: TradingBotItem) => void;
    onOpenBotBuilder?: () => void;
    handleTabChange?: (tabIndex: number) => void;
}

const injectXmlIntoWorkspace = (xmlText: string): boolean => {
    const win = window as unknown as Record<string, unknown>;
    const Blockly = (win.Blockly || (win.DBot as Record<string, unknown> | undefined)?.Blockly) as
        | {
              derivWorkspace?: {
                  clear?: () => void;
                  scrollCenter?: () => void;
              };
              getMainWorkspace?: () => {
                  clear?: () => void;
                  scrollCenter?: () => void;
              };
              Xml?: {
                  textToDom?: (text: string) => Element;
                  domToWorkspace?: (dom: Element, workspace: unknown) => void;
                  clearWorkspaceAndLoadFromXml?: (dom: Element, workspace: unknown) => void;
              };
          }
        | undefined;

    const workspace = Blockly?.derivWorkspace || Blockly?.getMainWorkspace?.();
    if (!Blockly?.Xml || !workspace) {
        return false;
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const xmlRoot = doc.documentElement;
    if (!xmlRoot || xmlRoot.nodeName === 'parsererror') {
        throw new Error('Invalid XML strategy file');
    }

    const blocklyDom =
        Blockly.Xml.textToDom?.(xmlText) || (xmlRoot as unknown as Element);

    if (typeof Blockly.Xml.clearWorkspaceAndLoadFromXml === 'function') {
        Blockly.Xml.clearWorkspaceAndLoadFromXml(blocklyDom, workspace);
    } else if (typeof Blockly.Xml.domToWorkspace === 'function') {
        workspace.clear?.();
        Blockly.Xml.domToWorkspace(blocklyDom, workspace);
    } else {
        return false;
    }

    workspace.scrollCenter?.();
    return true;
};

const BotTitleIcon: React.FC = () => (
    <svg
        width='20'
        height='20'
        viewBox='0 0 24 24'
        fill='none'
        stroke='currentColor'
        strokeWidth='2'
        strokeLinecap='round'
        strokeLinejoin='round'
        aria-hidden='true'
        style={{ flexShrink: 0, color: '#0f172a' }}
    >
        <path d='M12 8V4H8' />
        <rect width='16' height='12' x='4' y='8' rx='2' />
        <path d='M2 14h2' />
        <path d='M20 14h2' />
        <path d='M15 13v2' />
        <path d='M9 13v2' />
    </svg>
);

const TradingBotsLibrary: React.FC<TradingBotsLibraryProps> = ({
    bots = DEFAULT_BOTS,
    onLoadXml,
    onOpenBotBuilder,
    handleTabChange,
}) => {
    const [activeCategory, setActiveCategory] = useState<BotCategory>('Free Bots');
    const [searchQuery, setSearchQuery] = useState('');
    const [loadingId, setLoadingId] = useState<string | null>(null);
    const [statusMessage, setStatusMessage] = useState<string>('');

    useEffect(() => {
        document.documentElement.style.overflowY = 'auto';
        document.body.style.overflowY = 'auto';
    }, []);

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

    const switchToBotBuilder = () => {
        if (onOpenBotBuilder) {
            onOpenBotBuilder();
        } else if (handleTabChange) {
            // 0 = Dashboard, 1 = Bot Builder
            handleTabChange(1);
        }
    };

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

            switchToBotBuilder();

            // Give the Bot Builder tab a moment to mount Blockly if it was just switched
            let loadedIntoWorkspace = injectXmlIntoWorkspace(xmlText);
            if (!loadedIntoWorkspace) {
                await new Promise(resolve => setTimeout(resolve, 350));
                loadedIntoWorkspace = injectXmlIntoWorkspace(xmlText);
            }

            setStatusMessage(
                loadedIntoWorkspace
                    ? `Loaded "${bot.name}" directly into Bot Builder.`
                    : `Fetched "${bot.name}" and switched to Bot Builder. If the canvas was still initializing, use the Import icon or click load again.`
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
                padding: '20px 20px 96px',
                maxWidth: '1200px',
                margin: '0 auto',
                fontFamily: 'inherit',
                minHeight: 'calc(100vh - 180px)',
                maxHeight: 'calc(100vh - 140px)',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                boxSizing: 'border-box',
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
                    {searchQuery ? ` matching "${searchQuery}"` : ' yet'}. Upload `.xml` files to `public/` and register
                    them in `DEFAULT_BOTS`.
                </div>
            ) : (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                        gap: '20px',
                    }}
                >
                    {filteredBots.map(bot => {
                        const isLoading = loadingId === bot.id;
                        return (
                            <div
                                key={bot.id}
                                style={{
                                    position: 'relative',
                                    border: '1.5px solid #cbd5e1',
                                    borderRadius: '14px',
                                    padding: '22px 20px 20px',
                                    backgroundColor: '#ffffff',
                                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'space-between',
                                    gap: '16px',
                                }}
                            >
                                <span
                                    style={{
                                        position: 'absolute',
                                        top: '10px',
                                        right: '12px',
                                        fontSize: '10px',
                                        fontWeight: 800,
                                        letterSpacing: '0.04em',
                                        padding: '3px 9px',
                                        borderRadius: '6px',
                                        backgroundColor: '#dcfce7',
                                        color: '#166534',
                                    }}
                                >
                                    {bot.badge}
                                </span>

                                <div style={{ textAlign: 'center', paddingTop: '8px' }}>
                                    <div
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '8px',
                                            marginBottom: '6px',
                                        }}
                                    >
                                        <BotTitleIcon />
                                        <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>
                                            {bot.name}
                                        </h3>
                                    </div>

                                    <div style={{ color: '#f59e0b', fontSize: '14px', marginBottom: '10px' }}>
                                        {bot.rating}
                                    </div>

                                    <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: '#475569' }}>
                                        {bot.description}
                                    </p>
                                </div>

                                <button
                                    type='button'
                                    disabled={isLoading}
                                    onClick={() => handleLoadBot(bot)}
                                    style={{
                                        width: '100%',
                                        padding: '11px 14px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        backgroundColor: '#0284c7',
                                        color: '#ffffff',
                                        fontWeight: 700,
                                        cursor: isLoading ? 'wait' : 'pointer',
                                    }}
                                >
                                    {isLoading ? 'LOADING BOT...' : bot.buttonLabel || 'LOAD FREE BOT'}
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
