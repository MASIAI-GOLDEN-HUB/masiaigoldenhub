import React, { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { observer } from 'mobx-react-lite';
import { generateOAuthURL } from '@/components/shared';
import Button from '@/components/shared_ui/button';
import useActiveAccount from '@/hooks/api/account/useActiveAccount';
import { useApiBase } from '@/hooks/useApiBase';
import { useLogout } from '@/hooks/useLogout';
import { useStore } from '@/hooks/useStore';
import { Localize } from '@deriv-com/translations';
import { Header, useDevice, Wrapper } from '@deriv-com/ui';
import AccountSwitcher from './account-switcher';
import MenuItems from './menu-items';
import MobileMenu from './mobile-menu';
import './header.scss';

const FALLBACK_KES_PER_USD = 129.97;
type DisplayCurrency = 'USD' | 'KSH';

interface RawAmountMeta {
    amount: number;
    curr: DisplayCurrency;
    sign: string;
    space: string;
}

interface ElementSplitMeta {
    amountNode: Text;
    currNode: Text | null;
    amount: number;
    curr: DisplayCurrency;
    sign: string;
    space: string;
}

const parseBalanceValue = (value: unknown): number | null => {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const noCommas = trimmed.replace(/,/g, '');
        const dotParts = noCommas.split('.');
        const normalized =
            dotParts.length > 2
                ? `${dotParts.slice(0, -1).join('')}.${dotParts[dotParts.length - 1]}`
                : noCommas;
        const parsed = Number(normalized);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
};

const formatCurrencyNumber = (amount: number): string =>
    amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

const CURRENCY_AMOUNT_REGEX = /([+-]?\d[\d,]*(?:\.\d+)?)(\s*)(USD|KES|KSH)\b/gi;
const SINGLE_AMOUNT_RE = /^([+-]?\d[\d,]*(?:\.\d+)?)$/;
const CURRENCY_CODE_RE = /^(USD|KES|KSH)$/i;
const SKIPPED_PARENT_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'BUTTON',
    'CODE',
    'PRE',
]);

const normalizeCurrency = (raw: string): DisplayCurrency =>
    raw.toUpperCase() === 'KES' || raw.toUpperCase() === 'KSH' ? 'KSH' : 'USD';

const syncZeroedSummaryTotals = (
    rowStakesUsd: number,
    rowPnlUsd: number,
    displayCurrency: DisplayCurrency,
    convertAmount: (amount: number, fromCurr: DisplayCurrency, toCurr: DisplayCurrency) => number
) => {
    const sections = Array.from(
        document.querySelectorAll('div, section, footer') as NodeListOf<HTMLElement>
    );

    for (const section of sections) {
        if (section.closest('.mgh-header-tools')) continue;
        const text = section.textContent || '';
        if (!/Total stake/i.test(text) || !/Total profit\/loss/i.test(text)) continue;
        if (section.querySelectorAll('div, section, footer').length > 25) continue;

        const candidates = Array.from(
            section.querySelectorAll('span, div, p, strong, b') as NodeListOf<HTMLElement>
        ).filter((el) => el.children.length === 0 && !el.closest('.mgh-header-tools'));

        for (const el of candidates) {
            const raw = (el.textContent || '').trim();
            if (!/^[+-]?0(?:\.0+)?\s*(?:USD|KES|KSH)?$/i.test(raw)) continue;

            const parentText = (el.parentElement?.textContent || '').toLowerCase();
            const isPnl =
                parentText.includes('profit/loss') || raw.startsWith('+') || raw.startsWith('-');
            const isStake = parentText.includes('total stake');
            const isPayout = parentText.includes('total payout');

            if (isPnl && rowPnlUsd !== 0) {
                const convertedPnl = convertAmount(Math.abs(rowPnlUsd), 'USD', displayCurrency);
                const sign = rowPnlUsd >= 0 ? '+' : '-';
                el.textContent = `${sign}${formatCurrencyNumber(convertedPnl)} ${displayCurrency}`;
            } else if (isStake && rowStakesUsd > 0) {
                const convertedStake = convertAmount(rowStakesUsd, 'USD', displayCurrency);
                el.textContent = `${formatCurrencyNumber(convertedStake)} ${displayCurrency}`;
            } else if (isPayout && rowStakesUsd + rowPnlUsd > 0) {
                const payoutUsd = Math.max(0, rowStakesUsd + rowPnlUsd);
                const convertedPayout = convertAmount(payoutUsd, 'USD', displayCurrency);
                el.textContent = `${formatCurrencyNumber(convertedPayout)} ${displayCurrency}`;
            }
        }
    }
};

const AppHeader = observer(() => {
    const { isDesktop } = useDevice();
    const { isAuthorizing, activeLoginid, setIsAuthorizing } = useApiBase();
    const { client } = useStore() ?? {};
    const [authTimeout, setAuthTimeout] = useState(false);
    const is_account_regenerating = client?.is_account_regenerating || false;

    const [kesRate, setKesRate] = useState<number>(FALLBACK_KES_PER_USD);
    const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>('USD');
    const [showSocials, setShowSocials] = useState<boolean>(false);

    const [isOAuthPending, setIsOAuthPending] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return Boolean(params.get('code') && params.get('state'));
    });

    const { data: activeAccount } = useActiveAccount({
        allBalanceData: client?.all_accounts_balance,
        directBalance: client?.balance,
    });

    const handleLogout = useLogout();

    const { baseBalance, hasValidBalance } = useMemo(() => {
        const loginid = activeLoginid || client?.loginid;
        const accountEntry =
            loginid && client?.all_accounts_balance?.accounts
                ? client.all_accounts_balance.accounts[loginid]
                : undefined;

        const candidates = [activeAccount?.balance, client?.balance, accountEntry?.balance];
        for (const candidate of candidates) {
            const parsed = parseBalanceValue(candidate);
            if (parsed !== null) {
                return { baseBalance: parsed, hasValidBalance: true };
            }
        }
        return { baseBalance: 0, hasValidBalance: false };
    }, [
        activeAccount?.balance,
        client?.balance,
        client?.all_accounts_balance,
        activeLoginid,
        client?.loginid,
    ]);

    const baseCurrency = useMemo(() => {
        const curr = String(activeAccount?.currency || client?.currency || 'USD').toUpperCase();
        return curr === 'KES' || curr === 'KSH' ? 'KSH' : 'USD';
    }, [activeAccount?.currency, client?.currency]);

    const convertAmount = useCallback(
        (amount: number, fromCurr: DisplayCurrency, toCurr: DisplayCurrency): number => {
            if (fromCurr === toCurr) return amount;
            if (fromCurr === 'USD' && toCurr === 'KSH') return amount * kesRate;
            return kesRate > 0 ? amount / kesRate : 0;
        },
        [kesRate]
    );

    const convertedBalance = useMemo(
        () => convertAmount(baseBalance, baseCurrency, displayCurrency),
        [convertAmount, baseBalance, baseCurrency, displayCurrency]
    );

    const formattedConvertedBalance = useMemo(
        () => `${formatCurrencyNumber(convertedBalance)} ${displayCurrency}`,
        [convertedBalance, displayCurrency]
    );

    useEffect(() => {
        let isMounted = true;

        const syncRate = async () => {
            try {
                const response = await fetch('https://open.er-api.com/v6/latest/USD');
                const payload = await response.json();
                const liveKes = Number(payload?.rates?.KES);
                if (isMounted && Number.isFinite(liveKes) && liveKes > 0) {
                    setKesRate(liveKes);
                }
            } catch {
                // Keep current/fallback rate when offline or rate-limited
            }
        };

        syncRate();
        const interval = window.setInterval(syncRate, 15 * 60 * 1000);

        return () => {
            isMounted = false;
            window.clearInterval(interval);
        };
    }, []);

    useEffect(() => {
        let isSyncingDom = false;
        const textNodeMeta = new WeakMap<Text, RawAmountMeta[]>();
        const splitElementMeta = new WeakMap<HTMLElement, ElementSplitMeta>();

        const recordRowMetrics = (
            rawText: string,
            amount: number,
            curr: DisplayCurrency,
            sign: string,
            totals: { stakesUsd: number; pnlUsd: number }
        ) => {
            const usdValue = convertAmount(amount, curr, 'USD');
            const trimmed = rawText.trim();
            if (sign === '+' || sign === '-' || /^[+-]/.test(trimmed)) {
                totals.pnlUsd += sign === '-' ? -usdValue : usdValue;
            } else if (/^\d[\d,]*(?:\.\d+)?(?:\s*(?:USD|KES|KSH))?$/i.test(trimmed)) {
                totals.stakesUsd += usdValue;
            }
        };

        const convertSingleTextNode = (
            node: Text,
            totals: { stakesUsd: number; pnlUsd: number }
        ) => {
            const parentEl = node.parentElement;
            if (!parentEl || SKIPPED_PARENT_TAGS.has(parentEl.tagName)) return;
            if (parentEl.closest('.mgh-header-tools')) return;

            const currentVal = node.nodeValue || '';
            let entries = textNodeMeta.get(node);

            if (!entries) {
                CURRENCY_AMOUNT_REGEX.lastIndex = 0;
                const matches = Array.from(currentVal.matchAll(CURRENCY_AMOUNT_REGEX));
                if (matches.length === 0) return;

                const parsedEntries: RawAmountMeta[] = [];
                for (const match of matches) {
                    const rawNum = parseBalanceValue(match[1]);
                    if (rawNum === null) continue;
                    const curr = normalizeCurrency(match[3]);
                    const sign = match[1].startsWith('+')
                        ? '+'
                        : match[1].startsWith('-')
                          ? '-'
                          : '';
                    parsedEntries.push({
                        amount: Math.abs(rawNum),
                        curr,
                        sign,
                        space: match[2] || ' ',
                    });
                }

                if (parsedEntries.length === 0) return;
                entries = parsedEntries;
                textNodeMeta.set(node, entries);
            }

            entries.forEach((meta) => {
                recordRowMetrics(currentVal, meta.amount, meta.curr, meta.sign, totals);
            });

            let idx = 0;
            CURRENCY_AMOUNT_REGEX.lastIndex = 0;
            const nextVal = currentVal.replace(CURRENCY_AMOUNT_REGEX, (fullMatch) => {
                const meta = entries?.[idx++];
                if (!meta) return fullMatch;
                const converted = convertAmount(meta.amount, meta.curr, displayCurrency);
                return `${meta.sign}${formatCurrencyNumber(Math.abs(converted))}${meta.space}${displayCurrency}`;
            });

            if (nextVal !== currentVal) {
                node.nodeValue = nextVal;
            }
        };

        const convertSplitElements = (totals: { stakesUsd: number; pnlUsd: number }) => {
            const elements = Array.from(
                document.querySelectorAll('td, div, span, p, strong, b') as NodeListOf<HTMLElement>
            );

            for (const el of elements) {
                if (SKIPPED_PARENT_TAGS.has(el.tagName)) continue;
                if (el.closest('.mgh-header-tools')) continue;

                let meta = splitElementMeta.get(el);
                if (!meta) {
                    const textParts: Array<{ node: Text; text: string }> = [];
                    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                    let n = walker.nextNode();
                    while (n) {
                        const txt = (n.nodeValue || '').trim();
                        if (txt) {
                            textParts.push({ node: n as Text, text: txt });
                        }
                        n = walker.nextNode();
                    }

                    if (textParts.length >= 2 && textParts.length <= 4) {
                        const amountIdx = textParts.findIndex((p) => SINGLE_AMOUNT_RE.test(p.text));
                        const currIdx = textParts.findIndex((p) => CURRENCY_CODE_RE.test(p.text));
                        if (amountIdx !== -1 && currIdx !== -1 && amountIdx !== currIdx) {
                            const rawNum = parseBalanceValue(textParts[amountIdx].text);
                            if (rawNum !== null) {
                                const sign = textParts[amountIdx].text.startsWith('+')
                                    ? '+'
                                    : textParts[amountIdx].text.startsWith('-')
                                      ? '-'
                                      : '';
                                meta = {
                                    amountNode: textParts[amountIdx].node,
                                    currNode: textParts[currIdx].node,
                                    amount: Math.abs(rawNum),
                                    curr: normalizeCurrency(textParts[currIdx].text),
                                    sign,
                                    space: '',
                                };
                                splitElementMeta.set(el, meta);
                            }
                        }
                    }
                }

                if (meta) {
                    recordRowMetrics(
                        meta.amountNode.nodeValue || '',
                        meta.amount,
                        meta.curr,
                        meta.sign,
                        totals
                    );
                    const converted = convertAmount(meta.amount, meta.curr, displayCurrency);
                    const nextNumStr = `${meta.sign}${formatCurrencyNumber(Math.abs(converted))}`;
                    if (meta.amountNode.nodeValue !== nextNumStr) {
                        meta.amountNode.nodeValue = nextNumStr;
                    }
                    if (meta.currNode && meta.currNode.nodeValue !== displayCurrency) {
                        meta.currNode.nodeValue = displayCurrency;
                    }
                }
            }
        };

        const applyConversions = () => {
            if (isSyncingDom) return;
            isSyncingDom = true;

            try {
                if (hasValidBalance) {
                    const balanceEl = document.querySelector(
                        '.acc-info__balance, .account-switcher__balance, [data-testid="dt_balance"]'
                    ) as HTMLElement | null;
                    if (balanceEl && balanceEl.textContent !== formattedConvertedBalance) {
                        balanceEl.textContent = formattedConvertedBalance;
                    }
                }

                const totals = { stakesUsd: 0, pnlUsd: 0 };

                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let currentNode = walker.nextNode();
                while (currentNode) {
                    convertSingleTextNode(currentNode as Text, totals);
                    currentNode = walker.nextNode();
                }

                convertSplitElements(totals);
                syncZeroedSummaryTotals(
                    totals.stakesUsd,
                    totals.pnlUsd,
                    displayCurrency,
                    convertAmount
                );
            } finally {
                isSyncingDom = false;
            }
        };

        applyConversions();
        const observer = new MutationObserver(applyConversions);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });

        return () => observer.disconnect();
    }, [hasValidBalance, formattedConvertedBalance, displayCurrency, convertAmount]);

    const handleSelectKsh = useCallback(() => {
        setDisplayCurrency('KSH');
    }, []);

    const handleSelectUsd = useCallback(() => {
        setDisplayCurrency('USD');
    }, []);

    useEffect(() => {
        if (!isOAuthPending) return;

        if (activeLoginid) {
            setIsOAuthPending(false);
            return;
        }

        const timer = setTimeout(() => setIsOAuthPending(false), 30_000);
        return () => clearTimeout(timer);
    }, [isOAuthPending, activeLoginid]);

    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const account_id = urlParams.get('account_id');
        if (account_id) {
            setIsAuthorizing(true);
        }
    }, [setIsAuthorizing]);

    useEffect(() => {
        if (isOAuthPending) return;

        const timer = setTimeout(() => {
            if (isAuthorizing && !activeLoginid) {
                setAuthTimeout(true);
                setIsAuthorizing(false);
            }
        }, 5000);

        if (activeLoginid || !isAuthorizing) {
            if (authTimeout) setAuthTimeout(false);
            clearTimeout(timer);
        }

        return () => clearTimeout(timer);
    }, [isAuthorizing, activeLoginid, setIsAuthorizing, authTimeout, isOAuthPending]);

    const handleSignup = useCallback(async () => {
        try {
            setIsAuthorizing(true);
            const oauthUrl = await generateOAuthURL('registration');
            if (oauthUrl) {
                window.location.replace(oauthUrl);
            } else {
                console.error('Failed to generate OAuth URL for signup');
                setIsAuthorizing(false);
            }
        } catch (error) {
            console.error('Signup redirection failed:', error);
            setIsAuthorizing(false);
        }
    }, [setIsAuthorizing]);

    const handleLogin = useCallback(async () => {
        try {
            setIsAuthorizing(true);
            const oauthUrl = await generateOAuthURL();

            if (oauthUrl) {
                window.location.replace(oauthUrl);
            } else {
                console.error('Failed to generate OAuth URL');
                setIsAuthorizing(false);
            }
        } catch (error) {
            console.error('Login redirection failed:', error);
            setIsAuthorizing(false);
        }
    }, [setIsAuthorizing]);

    const renderLeftConverter = useCallback(
        () => (
            <div className='mgh-header-tools mgh-header-tools--left'>
                <div className='mgh-converter' title={`Rate: 1 USD = ${kesRate.toFixed(2)} KSH`}>
                    <button
                        type='button'
                        className={clsx('mgh-curr-btn', { 'is-active': displayCurrency === 'KSH' })}
                        onClick={handleSelectKsh}
                    >
                        KSH
                    </button>
                    <button
                        type='button'
                        className={clsx('mgh-curr-btn', { 'is-active': displayCurrency === 'USD' })}
                        onClick={handleSelectUsd}
                    >
                        USD
                    </button>
                </div>

                <div className='mgh-social-wrap'>
                    <button
                        type='button'
                        className='mgh-social-trigger'
                        onClick={() => setShowSocials((prev) => !prev)}
                        aria-expanded={showSocials}
                        aria-label='Call and Socials'
                    >
                        {isDesktop ? '📞 Call & Socials' : '📞'}
                    </button>

                    {showSocials && (
                        <div className='mgh-social-popover'>
                            <a href='tel:+254768233459' className='mgh-social-link'>
                                📞 Call / Direct: +254768233459
                            </a>
                            <a
                                href='https://wa.me/254768233459'
                                target='_blank'
                                rel='noreferrer'
                                className='mgh-social-link'
                            >
                                💬 WhatsApp
                            </a>
                            <a
                                href='https://t.me/YOUR_TELEGRAM_HANDLE'
                                target='_blank'
                                rel='noreferrer'
                                className='mgh-social-link'
                            >
                                ✈️ Telegram
                            </a>
                            <a
                                href='https://youtube.com/@YOUR_YOUTUBE_HANDLE'
                                target='_blank'
                                rel='noreferrer'
                                className='mgh-social-link'
                            >
                                ▶️ YouTube
                            </a>
                            <a
                                href='https://instagram.com/YOUR_INSTAGRAM_HANDLE'
                                target='_blank'
                                rel='noreferrer'
                                className='mgh-social-link'
                            >
                                📷 Instagram
                            </a>
                            <a
                                href='https://facebook.com/YOUR_FACEBOOK_HANDLE'
                                target='_blank'
                                rel='noreferrer'
                                className='mgh-social-link'
                            >
                                📘 Facebook
                            </a>
                        </div>
                    )}
                </div>
            </div>
        ),
        [kesRate, displayCurrency, isDesktop, showSocials, handleSelectKsh, handleSelectUsd]
    );

    const renderAccountSection = useCallback(
        (position: 'left' | 'right' = 'right') => {
            if (position === 'left') {
                return null;
            }

            if (activeLoginid && !is_account_regenerating) {
                return (
                    <div className='auth-actions'>
                        <div className='account-info'>
                            <AccountSwitcher activeAccount={activeAccount} />
                        </div>
                    </div>
                );
            } else if (
                !isOAuthPending &&
                ((!is_account_regenerating && !isAuthorizing && !activeLoginid) || authTimeout)
            ) {
                const isAuthConfigured = Boolean(process.env.NEXT_PUBLIC_DERIV_APP_ID);
                return (
                    <div className='auth-actions'>
                        <Button tertiary disabled={!isAuthConfigured} onClick={handleLogin}>
                            <Localize i18n_default_text='Log in' />
                        </Button>
                        <Button primary_light disabled={!isAuthConfigured} onClick={handleSignup}>
                            <Localize i18n_default_text='Sign up' />
                        </Button>
                    </div>
                );
            } else {
                return (
                    <div className='auth-actions auth-actions--loading'>
                        <svg
                            className='auth-actions__spinner'
                            viewBox='0 0 24 24'
                            fill='none'
                            xmlns='http://www.w3.org/2000/svg'
                        >
                            <circle
                                cx='12'
                                cy='12'
                                r='10'
                                stroke='currentColor'
                                strokeWidth='2.5'
                                strokeLinecap='round'
                                strokeDasharray='31.416'
                                strokeDashoffset='10'
                            />
                        </svg>
                    </div>
                );
            }
        },
        [
            isAuthorizing,
            activeLoginid,
            activeAccount,
            authTimeout,
            is_account_regenerating,
            isOAuthPending,
            handleLogin,
            handleSignup,
        ]
    );

    if (client?.should_hide_header) return null;

    return (
        <>
            <Header
                className={clsx('app-header', {
                    'app-header--desktop': isDesktop,
                    'app-header--mobile': !isDesktop,
                })}
            >
                <Wrapper variant='left'>
                    <MobileMenu onLogout={handleLogout} />
                    {renderLeftConverter()}
                    {isDesktop && <MenuItems />}
                </Wrapper>
                <Wrapper variant='right'>
                    {renderAccountSection('right')}
                </Wrapper>
            </Header>
        </>
    );
});

export default AppHeader;
