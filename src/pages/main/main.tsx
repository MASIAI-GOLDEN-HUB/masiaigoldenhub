import React, { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Dashboard } from '@/components/dashboard';
import { useStore } from '@/hooks/useStore';
import { useDevice } from '@deriv-com/ui';
import OnboardTourHandler from '../tutorials/dbot-tours/onboarding-tour';
import InfoPanel from './info-panel';

type TMobileIconGuide = {
    handleTabChange: (active_number: number) => void;
};

const TAB_INDEX_MAP: Record<string, number> = {
    dashboard: 0,
    bot_builder: 1,
    charts: 2,
    tutorials: 3,
    trading_bots: 4,
    bulk_trader: 5,
    analysis_tool: 6,
    trading_view: 7,
    pro_ai: 8,
    manual_trader: 9,
    ai_scanner: 10,
    dual_edge: 1,
    copy_trading: 4,
};

const DashboardComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const store = useStore();
    const { dashboard, run_panel, load_modal } = store;
    const { active_tab } = dashboard;
    const { isDesktop } = useDevice();
    const [isFastExecution, setIsFastExecution] = useState(true);

    const handleNavigateTab = (tabId: string) => {
        if (tabId === 'bot_builder' && load_modal?.toggleLoadModal) {
            load_modal.toggleLoadModal();
            return;
        }
        const targetIndex = TAB_INDEX_MAP[tabId];
        if (typeof targetIndex === 'number') {
            handleTabChange(targetIndex);
        }
    };

    const handleRunBot = () => {
        if (run_panel?.onRunButtonClick) {
            run_panel.onRunButtonClick();
        } else {
            handleTabChange(1);
        }
    };

    return (
        <React.Fragment>
            <Dashboard
                onNavigateTab={handleNavigateTab}
                isFastExecution={isFastExecution}
                onToggleFastExecution={() => setIsFastExecution((prev) => !prev)}
                onRunBot={handleRunBot}
            />
            <InfoPanel />
            {active_tab === 0 && <OnboardTourHandler is_mobile={!isDesktop} />}
        </React.Fragment>
    );
});

export default DashboardComponent;
