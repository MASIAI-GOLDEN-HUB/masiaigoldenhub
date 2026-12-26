import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { getSourceText, rewriteText, TextCache } from './dom-text-rewrite';
import MenuItems from './menu-items';
import MobileMenu from './mobile-menu';
import './header.scss';

const FALLBACK_KES_PER_USD = 129.97;
type DisplayCurrency = 'USD' | 'KSH';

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
    // Kept across effect re-runs so the originals survive balance and rate updates
    const textCache = useRef<TextCache>(new WeakMap());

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
        const cache = textCache.current;

        const formatConverted = (raw: string, currency: string, sign: string) => {
            const amount = parseBalanceValue(raw);
            if (amount === null) return null;
            const converted = convertAmount(Math.abs(amount), normalizeCurrency(currency), displayCurrency);
            return `${sign}${formatCurrencyNumber(Math.abs(converted))}`;
        };

        const getSign = (raw: string) => (raw.startsWith('+') ? '+' : raw.startsWith('-') ? '-' : '');

        const convertSingleTextNode = (node: Text) => {
            const parentEl = node.parentElement;
            if (!parentEl || SKIPPED_PARENT_TAGS.has(parentEl.tagName)) return;
            if (parentEl.closest('.mgh-header-tools')) return;
            if (!getSourceText(cache, node).match(CURRENCY_AMOUNT_REGEX)) return;

            rewriteText(cache, node, source =>
                source.replace(CURRENCY_AMOUNT_REGEX, (full, num: string, space: string, curr: string) => {
                    const next = formatConverted(num, curr, getSign(num));
                    return next === null ? full : `${next}${space || ' '}${displayCurrency}`;
                })
            );
        };

        // Amount and currency code rendered as separate text nodes
        const convertSplitElements = () => {
            const elements = document.querySelectorAll('td, div, span, p, strong, b') as NodeListOf<HTMLElement>;

            elements.forEach(el => {
                if (el.closest('.mgh-header-tools')) return;

                const parts: Text[] = [];
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                let n = walker.nextNode();
                while (n && parts.length <= 4) {
                    if ((n.nodeValue || '').trim()) parts.push(n as Text);
                    n = walker.nextNode();
                }
                if (parts.length < 2 || parts.length > 4) return;

                const text = (node: Text) => getSourceText(cache, node).trim();
                const amountNode = parts.find(node => SINGLE_AMOUNT_RE.test(text(node)));
                const currNode = parts.find(node => CURRENCY_CODE_RE.test(text(node)));
                if (!amountNode || !currNode) return;

                const currency = text(currNode);
                rewriteText(cache, amountNode, source => {
                    const raw = source.trim();
                    return formatConverted(raw, currency, getSign(raw)) ?? source;
                });
                rewriteText(cache, currNode, () => displayCurrency);
            });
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

                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let currentNode = walker.nextNode();
                while (currentNode) {
                    convertSingleTextNode(currentNode as Text);
                    currentNode = walker.nextNode();
                }

                convertSplitElements();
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
