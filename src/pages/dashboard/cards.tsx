// @ts-nocheck — vendored bot code with known upstream type gaps; see AGENTS.md
import React from 'react';
import { observer } from 'mobx-react-lite';
import GoogleDrive from '@/components/load-modal/google-drive';
import Dialog from '@/components/shared_ui/dialog';
import MobileFullPageModal from '@/components/shared_ui/mobile-full-page-modal';
import { useStore } from '@/hooks/useStore';
import { localize } from '@deriv-com/translations';
import { useDevice } from '@deriv-com/ui';

type TCardProps = {
    has_dashboard_strategies: boolean;
    is_mobile: boolean;
};

// The dashboard tiles were removed. Only the Google Drive popup remains.
// Props are kept so the parent component doesn't need to change.
const Cards = observer((_props: TCardProps) => {
    const { dashboard } = useStore();
    const { isDesktop } = useDevice();
    const { onCloseDialog, dialog_options, is_dialog_open, setPreviewOnPopup } = dashboard;

    return !isDesktop ? (
        <Dialog
            title={dialog_options.title}
            is_visible={is_dialog_open}
            onCancel={onCloseDialog}
            is_mobile_full_width
            className='dc-dialog__wrapper--google-drive'
            has_close_icon
        >
            <GoogleDrive />
        </Dialog>
    ) : (
        <MobileFullPageModal
            is_modal_open={is_dialog_open}
            className='load-strategy__wrapper'
            header={localize('Load strategy')}
            onClickClose={() => {
                setPreviewOnPopup(false);
                onCloseDialog();
            }}
            height_offset='80px'
        >
            <div label='Google Drive' className='google-drive-label'>
                <GoogleDrive />
            </div>
        </MobileFullPageModal>
    );
});

export default Cards;
