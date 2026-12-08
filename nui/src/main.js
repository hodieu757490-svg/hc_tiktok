import { createApp, defineComponent } from '../vendor/vue.esm-browser.prod.js';
import { state, applySession } from './store.js';
import { postNUI } from './nui.js';
import { connect, disconnect } from './bridge.js';
import { loadHistory, flushHistory } from './history.js';
import Overlay from './components/Overlay.js';
import Settings from './components/Settings.js';

const App = defineComponent({
    components: { Overlay, Settings },
    setup: () => ({ state }),
    template: `<Overlay /><Settings v-if="state.ui" />`,
});

window.addEventListener('message', ({ data }) => {
    switch (data?.action) {
        case 'open':
            applySession(data);
            loadHistory(data.username);
            state.ui = true;
            return;
        case 'boot':
            applySession(data);
            loadHistory(data.username);
            if (state.settings.autoConnect) connect();
            return;
        case 'reset':
            flushHistory();
            disconnect();
            state.ui = false;
            state.username = null;
            return;
    }
});

createApp(App).mount('#app');

// Open the NUI in a browser for visual review: /nui/index.html?preview=1
if (new URLSearchParams(window.location.search).has('preview')) {
    applySession({
        username: 'demo_creator',
        effects: [
            { id: 'confetti', label: 'Pháo giấy' },
            { id: 'fireworks', label: 'Pháo hoa' },
            { id: 'vehicle', label: 'Tạo phương tiện' },
        ],
        settings: JSON.stringify({
            v: 1,
            autoConnect: false,
            rules: [
                { id: 'preview-gift', type: 'gift', giftId: '5655', effect: 'confetti', on: true, cap: 3, cd: 2 },
                { id: 'preview-like', type: 'like', every: 1000, effect: 'fireworks', on: true, cap: 1, cd: 5 },
            ],
        }),
    });
    state.ui = true;
}

postNUI('ready');
