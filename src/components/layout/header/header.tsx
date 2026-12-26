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
import { AppLogo } from '../app-logo';
import AccountSwitcher from './account-switcher';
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
        const cleaned = value.replace(/,/g, '').trim();
        if (!cleaned) return null;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
};

const AppHeader = observer(() => {
    const { isDesktop } = useDevice();
    const { isAuthorizing, activeLoginid, setIsAuthorizing } = useApiBase();
    const { client } = useStore() ?? {};
    const [authTimeout, setAuthTimeout] = useState(false);
    const is_account_regenerating = client?.is_account_regenerating || false;

    const [kesRate, setKesRate] = useState<number>(FALLBACK_KES_PER_USD);
    const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>('USD');
    const [kshAmount, setKshAmount] = useState<string>('1000');
    const [usdAmount, setUsdAmount] = useState<string>((1000 / FALLBACK_KES_PER_USD).toFixed(2));
    const [activeDirection, setActiveDirection] = useState<'ksh-to-usd' | 'usd-to-ksh'>('ksh-to-usd');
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

    const convertedBalance = useMemo(() => {
        if (displayCurrency === baseCurrency) {
            return baseBalance;
        }
        if (baseCurrency === 'USD' && displayCurrency === 'KSH') {
            return baseBalance * kesRate;
        }
        return kesRate > 0 ? baseBalance / kesRate : 0;
    }, [baseBalance, baseCurrency, displayCurrency, kesRate]);

    const formattedConvertedBalance = useMemo(() => {
        const amountStr = convertedBalance.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
        return `${amountStr} ${displayCurrency}`;
    }, [convertedBalance, displayCurrency]);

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
        if (!hasValidBalance) return;
        setKshAmount(
            (displayCurrency === 'KSH' ? convertedBalance : convertedBalance * kesRate).toFixed(2)
        );
        setUsdAmount(
            (displayCurrency === 'USD' ? convertedBalance : convertedBalance / kesRate).toFixed(2)
        );
    }, [hasValidBalance, convertedBalance, displayCurrency, kesRate]);

    useEffect(() => {
        if (activeDirection === 'ksh-to-usd') {
            const parsedKsh = parseFloat(kshAmount);
            setUsdAmount(
                Number.isFinite(parsedKsh) && parsedKsh >= 0 ? (parsedKsh / kesRate).toFixed(2) : '0.00'
            );
        } else {
            const parsedUsd = parseFloat(usdAmount);
            setKshAmount(
                Number.isFinite(parsedUsd) && parsedUsd >= 0 ? (parsedUsd * kesRate).toFixed(2) : '0.00'
            );
        }
    }, [kesRate, kshAmount, usdAmount, activeDirection]);

    useEffect(() => {
        if (!hasValidBalance) return;

        const applyBalanceText = () => {
            const balanceEl = document.querySelector(
                '.acc-info__balance, .account-switcher__balance, [data-testid="dt_balance"]'
            ) as HTMLElement | null;
            if (balanceEl && balanceEl.textContent !== formattedConvertedBalance) {
                balanceEl.textContent = formattedConvertedBalance;
            }
        };

        applyBalanceText();
        const observer = new MutationObserver(applyBalanceText);
        const headerRoot = document.querySelector('.app-header, .deriv-header') || document.body;
        observer.observe(headerRoot, { childList: true, subtree: true, characterData: true });

        return () => observer.disconnect();
    }, [hasValidBalance, formattedConvertedBalance]);

    const handleSelectKsh = useCallback(() => {
        setDisplayCurrency('KSH');
        setActiveDirection('ksh-to-usd');
    }, []);

    const handleSelectUsd = useCallback(() => {
        setDisplayCurrency('USD');
        setActiveDirection('usd-to-ksh');
    }, []);

    const handleKshInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setActiveDirection('ksh-to-usd');
        setKshAmount(e.target.value);
    }, []);

    const handleUsdInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setActiveDirection('usd-to-ksh');
        setUsdAmount(e.target.value);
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
                    {isDesktop && (
                        <input
                            type='number'
                            min='0'
                            step='any'
                            value={kshAmount}
                            onChange={handleKshInput}
                            aria-label='Amount in KSH'
                        />
                    )}
                    <span className='mgh-converter__arrow' aria-hidden='true'>
                        ⇄
                    </span>
                    <button
                        type='button'
                        className={clsx('mgh-curr-btn', { 'is-active': displayCurrency === 'USD' })}
                        onClick={handleSelectUsd}
                    >
                        USD
                    </button>
                    {isDesktop && (
                        <input
                            type='number'
                            min='0'
                            step='any'
                            value={usdAmount}
                            onChange={handleUsdInput}
                            aria-label='Amount in USD'
                        />
                    )}
                    {isDesktop && hasValidBalance && (
                        <span className='mgh-converter__bal'>{formattedConvertedBalance}</span>
                    )}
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
                            <div className='mgh-social-popover__title'>Masiai Golden Hub — Contact</div>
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
        [
            kesRate,
            displayCurrency,
            isDesktop,
            kshAmount,
            usdAmount,
            hasValidBalance,
            formattedConvertedBalance,
            showSocials,
            handleSelectKsh,
            handleSelectUsd,
            handleKshInput,
            handleUsdInput,
        ]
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
                    <AppLogo />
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
