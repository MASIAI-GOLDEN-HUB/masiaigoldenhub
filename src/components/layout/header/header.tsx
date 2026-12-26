import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { observer } from 'mobx-react-lite';
import { generateOAuthURL } from '@/components/shared';
import Button from '@/components/shared_ui/button';
import useActiveAccount from '@/hooks/api/account/useActiveAccount';
import { useApiBase } from '@/hooks/useApiBase';
import { useLogout } from '@/hooks/useLogout';
import { useStore } from '@/hooks/useStore';
import { navigateToTransfer } from '@/utils/transfer-utils';
import { Localize } from '@deriv-com/translations';
import { Header, useDevice, Wrapper } from '@deriv-com/ui';
import { AppLogo } from '../app-logo';
import AccountSwitcher from './account-switcher';
import MenuItems from './menu-items';
import MobileMenu from './mobile-menu';
import './header.scss';

const FALLBACK_KES_PER_USD = 129.97;

const AppHeader = observer(() => {
    const { isDesktop } = useDevice();
    const { isAuthorizing, activeLoginid, setIsAuthorizing, authData } = useApiBase();
    const { client } = useStore() ?? {};
    const [authTimeout, setAuthTimeout] = useState(false);
    const is_account_regenerating = client?.is_account_regenerating || false;

    // Automatic KSH <-> USD converter state
    const [kesRate, setKesRate] = useState<number>(FALLBACK_KES_PER_USD);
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

    // Fetch live USD -> KES rate automatically on mount and refresh every 15 minutes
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

    // Automatically recalculate whenever rate or the edited currency changes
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

    const handleKshInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        setActiveDirection('ksh-to-usd');
        setKshAmount(e.target.value);
    };

    const handleUsdInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        setActiveDirection('usd-to-ksh');
        setUsdAmount(e.target.value);
    };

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

    const handleTransfer = useCallback(() => {
        const transferCurrency = authData?.currency;
        if (!transferCurrency) {
            console.error('No currency available for transfer');
            return;
        }
        navigateToTransfer(transferCurrency);
    }, [authData?.currency]);

    const renderHeaderTools = useCallback(
        () => (
            <div className='mgh-header-tools'>
                <div className='mgh-converter' title={`Rate: 1 USD = ${kesRate.toFixed(2)} KSH`}>
                    <label className='mgh-converter__field'>
                        <span>KSH</span>
                        <input
                            type='number'
                            min='0'
                            step='any'
                            value={kshAmount}
                            onChange={handleKshInput}
                            aria-label='Amount in KSH'
                        />
                    </label>
                    <span className='mgh-converter__arrow' aria-hidden='true'>
                        ⇄
                    </span>
                    <label className='mgh-converter__field'>
                        <span>USD</span>
                        <input
                            type='number'
                            min='0'
                            step='any'
                            value={usdAmount}
                            onChange={handleUsdInput}
                            aria-label='Amount in USD'
                        />
                    </label>
                </div>

                <div className='mgh-social-wrap'>
                    <button
                        type='button'
                        className='mgh-social-trigger'
                        onClick={() => setShowSocials((prev) => !prev)}
                        aria-expanded={showSocials}
                    >
                        Call &amp; Socials
                    </button>

                    {showSocials && (
                        <div className='mgh-social-popover'>
                            <div className='mgh-social-popover__title'>Masiai Golden Hub</div>
                            <a href='tel:+254768233459' className='mgh-social-link'>
                                📞 Call: +254768233459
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
        [kesRate, kshAmount, usdAmount, showSocials]
    );

    const renderAccountSection = useCallback(
        (position: 'left' | 'right' = 'right') => {
            if (activeLoginid && !is_account_regenerating) {
                if (position === 'left' && !isDesktop) {
                    return (
                        <div className='auth-actions'>
                            <div className='account-info'>
                                <AccountSwitcher activeAccount={activeAccount} />
                            </div>
                        </div>
                    );
                } else if (position === 'right') {
                    return (
                        <div className='auth-actions'>
                            {isDesktop && renderHeaderTools()}
                            {isDesktop && (
                                <div className='account-info'>
                                    <AccountSwitcher activeAccount={activeAccount} />
                                </div>
                            )}
                            <Button
                                primary
                                disabled={client?.is_logging_out || !authData?.currency}
                                onClick={handleTransfer}
                            >
                                <Localize i18n_default_text='Transfer' />
                            </Button>
                        </div>
                    );
                }
            } else if (
                position === 'right' &&
                !isOAuthPending &&
                ((!is_account_regenerating && !isAuthorizing && !activeLoginid) || authTimeout)
            ) {
                const isAuthConfigured = Boolean(process.env.NEXT_PUBLIC_DERIV_APP_ID);
                return (
                    <div className='auth-actions'>
                        {isDesktop && renderHeaderTools()}
                        <Button tertiary disabled={!isAuthConfigured} onClick={handleLogin}>
                            <Localize i18n_default_text='Log in' />
                        </Button>
                        <Button primary_light disabled={!isAuthConfigured} onClick={handleSignup}>
                            <Localize i18n_default_text='Sign up' />
                        </Button>
                    </div>
                );
            } else if (position === 'right') {
                return (
                    <div className='auth-actions auth-actions--loading'>
                        {isDesktop && renderHeaderTools()}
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

            return null;
        },
        [
            isAuthorizing,
            isDesktop,
            activeLoginid,
            client,
            activeAccount,
            authTimeout,
            is_account_regenerating,
            isOAuthPending,
            authData,
            handleLogin,
            handleSignup,
            handleTransfer,
            renderHeaderTools,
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
                    {isDesktop ? <MenuItems /> : renderAccountSection('left')}
                </Wrapper>
                <Wrapper variant='right'>
                    {renderAccountSection('right')}
                </Wrapper>
            </Header>
        </>
    );
});

export default AppHeader;
