import React from 'react';
import './tab-scroll.scss';

const TabScroll = ({ children }: { children: React.ReactNode }) => (
    <div className='masiai-tab-scroll'>{children}</div>
);

export default TabScroll;
