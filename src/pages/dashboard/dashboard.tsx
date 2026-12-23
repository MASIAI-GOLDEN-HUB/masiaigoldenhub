import React from 'react';
import classNames from 'classnames';
import { observer } from 'mobx-react-lite';
import Text from '@/components/shared_ui/text';
import { useStore } from '@/hooks/useStore';
import { localize } from '@deriv-com/translations';
import { useDevice } from '@deriv-com/ui';
import OnboardTourHandler from '../tutorials/dbot-tours/onboarding-tour';
import Announcements from './announcements';
import Cards from './cards';

type TMobileIconGuide = {
    handleTabChange: (active_number: number) => void;
};

// Social media icons shown under the Dashboard options.
// To add TikTok or YouTube later, just paste the link into `href`. Icons with an empty link stay hidden.
const SOCIAL_LINKS = [
    { label: 'WhatsApp', href: 'https://wa.me/254768233459', bg: '#25D366', icon: 'whatsapp' },
    {
        label: 'WhatsApp group',
        href: 'https://chat.whatsapp.com/BfGJlsIUobMEzw9PJjxkCQ?s=cl&p=a&iam=2',
        bg: '#128C7E',
        icon: 'whatsapp',
    },
    { label: 'Telegram', href: 'https://t.me/Masiai_ke', bg: '#229ED9', icon: 'telegram' },
    { label: 'Instagram', href: 'https://instagram.com/masiai_golden1', bg: '#E1306C', icon: 'instagram' },
    { label: 'TikTok', href: '', bg: '#111827', icon: 'tiktok' },
    { label: 'YouTube', href: '', bg: '#FF0000', icon: 'youtube' },
].filter(item => item.href);

const DashboardComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client, google_drive } = useStore();
    const { dashboard_strategies } = load_modal;
    const { is_google_drive_configured } = google_drive;
    const { active_tab, active_tour } = dashboard;
    const has_dashboard_strategies = !!dashboard_strategies?.length;
    const { isDesktop, isTablet } = useDevice();

    return (
        <React.Fragment>
            <div
                className={classNames('tab__dashboard', {
                    'tab__dashboard--tour-active': active_tour,
                })}
            >
                <div className='tab__dashboard__content'>
                    {client.is_logged_in && (
                        <Announcements is_mobile={!isDesktop} is_tablet={isTablet} handleTabChange={handleTabChange} />
                    )}
                    <div className='quick-panel'>
                        <div
                            className={classNames('tab__dashboard__header', {
                                'tab__dashboard__header--listed': isDesktop && has_dashboard_strategies,
                            })}
                        >
                            <Text
                                className='title'
                                as='h2'
                                color='prominent'
                                size={isDesktop ? 'sm' : 's'}
                                lineHeight='xxl'
                                weight='bold'
                            >
                                {localize('Load or build your bot')}
                            </Text>
                            <Text
                                as='p'
                                color='prominent'
                                lineHeight='s'
                                size={isDesktop ? 's' : 'xxs'}
                                className={classNames('subtitle', { 'subtitle__has-list': has_dashboard_strategies })}
                            >
                                {is_google_drive_configured
                                    ? localize(
                                          'Welcome to MASIAI. Import a bot from your computer or Google Drive, build it from scratch, or start with a quick strategy.'
                                      )
                                    : localize(
                                          'Welcome to MASIAI. Import a bot from your computer, build it from scratch, or start with a quick strategy.'
                                      )}
                            </Text>
                        </div>

                        <Cards has_dashboard_strategies={has_dashboard_strategies} is_mobile={!isDesktop} />

                        <div
                            style={{
                                marginTop: '20px',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '14px',
                            }}
                        >
                            <div
                                style={{
                                    padding: '8px 18px',
                                    borderRadius: '999px',
                                    fontSize: '12px',
                                    fontWeight: 500,
                                    background: client.is_logged_in
                                        ? 'rgba(16, 185, 129, 0.14)'
                                        : 'rgba(59, 130, 246, 0.14)',
                                    color: client.is_logged_in ? '#047857' : '#1d4ed8',
                                }}
                            >
                                {client.is_logged_in
                                    ? localize('Connected to your account. Ready to trade.')
                                    : localize('Not logged in. Log in to start trading and access all features.')}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: isDesktop ? '10px' : '14px', flexWrap: 'wrap', padding: '0 12px' }}>
                                {SOCIAL_LINKS.map(item => (
                                    <a
                                        key={item.label}
                                        href={item.href}
                                        target='_blank'
                                        rel='noopener noreferrer'
                                        aria-label={item.label}
                                        title={item.label}
                                        style={{
                                            width: isDesktop ? '36px' : '44px',
                                            height: isDesktop ? '36px' : '44px',
                                            borderRadius: '999px',
                                            backgroundColor: item.bg,
                                            color: '#ffffff',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            textDecoration: 'none',
                                        }}
                                    >
                                        <img
                                            src={`https://cdn.simpleicons.org/${item.icon}/ffffff`}
                                            alt=''
                                            width={isDesktop ? 18 : 22}
                                            height={isDesktop ? 18 : 22}
                                            style={{ display: 'block' }}
                                        />
                                    </a>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            {active_tab === 0 && <OnboardTourHandler is_mobile={!isDesktop} />}
        </React.Fragment>
    );
});

export default DashboardComponent;
