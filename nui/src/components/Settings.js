import { defineComponent, reactive, ref, computed, onMounted, onUnmounted } from '../../vendor/vue.esm-browser.prod.js';
import { state, RULE_TYPES, sanitizeSettings, uid, effectLabel } from '../store.js';
import { postNUI } from '../nui.js';
import { connect, disconnect } from '../bridge.js';
import { syncGifts } from '../gifts.js';
import { icons } from '../icons.js';
import History from './History.js';
import GiftPicker from './GiftPicker.js';
import Dropdown from './Dropdown.js';

const STATUS_TEXT = {
    idle: 'Chưa kết nối',
    connecting: 'Đang kết nối…',
    reconnecting: 'Đang kết nối lại…',
    live: 'LIVE',
    offline: 'Chưa bắt đầu livestream',
    ended: 'Livestream đã kết thúc',
    ratelimited: 'Kết nối bị giới hạn',
    error: 'Không thể kết nối',
    denied: 'Không có quyền truy cập',
    replaced: 'Đã được kết nối từ nơi khác',
};

const TEST_FAIL = {
    cooldown: 'Vui lòng chờ một lát rồi thử lại',
    busy: 'Đang có hiệu ứng chạy',
    blocked: 'Hiện không thể chạy hiệu ứng này',
};

const DISCONNECTED = ['idle', 'denied', 'replaced'];

const clone = (value) => JSON.parse(JSON.stringify(value));

export default defineComponent({
    name: 'Settings',
    components: { History, GiftPicker, Dropdown },
    setup() {
        const tab = ref('rules');
        const draft = reactive(clone(state.settings));
        const savedJson = ref(JSON.stringify(state.settings));
        const dirty = computed(() => JSON.stringify(draft) !== savedJson.value);
        const connected = computed(() => !DISCONNECTED.includes(state.status));
        const full = computed(() => draft.rules.length >= state.limits.maxRules);

        const toast = ref(null);
        let toastTimer = null;
        const flash = (text, kind) => {
            toast.value = { text, kind };
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { toast.value = null; }, 2500);
        };

        const toggleConnection = () => (connected.value ? disconnect() : connect());

        const addRule = () => {
            if (full.value) return;
            draft.rules.push({ id: uid(), type: 'gift', giftId: '', effect: state.effects[0]?.id, on: true, cap: 1, cd: 0 });
        };

        const onTypeChange = (rule) => {
            if (rule.type === 'gift') rule.giftId ??= '';
            if (rule.type === 'giftValue') {
                rule.min ??= 1;
                rule.max ??= 99;
            }
            if (rule.type === 'like') rule.every ??= 100;
        };

        const removeRule = (index) => draft.rules.splice(index, 1);

        const test = async (rule) => {
            const res = await postNUI('runEffect', { id: rule.effect, n: 1, test: true, by: state.username, source: rule.type });
            if (res?.ok) return flash(`Đã thử: ${effectLabel(rule.effect)}`, 'success');
            flash(TEST_FAIL[res?.reason] ?? 'Hiện không thể thử', 'error');
        };

        const save = async () => {
            const clean = sanitizeSettings(clone(draft));
            const ok = await postNUI('saveSettings', { json: JSON.stringify(clean), autoConnect: clean.autoConnect });
            if (!ok) return flash('Lưu không thành công', 'error');
            state.settings = clean;
            draft.autoConnect = clean.autoConnect;
            draft.rules = clone(clean.rules);
            savedJson.value = JSON.stringify(draft);
            flash('Đã lưu', 'success');
        };

        const close = () => {
            state.ui = false;
            postNUI('close');
        };

        const onKey = (e) => {
            if (e.key === 'Escape') close();
        };

        onMounted(() => {
            window.addEventListener('keydown', onKey);
            syncGifts();
        });
        onUnmounted(() => {
            window.removeEventListener('keydown', onKey);
            clearTimeout(toastTimer);
        });

        return {
            state, icons, RULE_TYPES, STATUS_TEXT, tab, draft, dirty, connected, full, toast,
            toggleConnection, addRule, onTypeChange, removeRule, test, save, close,
        };
    },
    template: `
        <div class="settings-backdrop">
            <div class="settings">
                <header class="settings-head">
                    <span class="settings-logo" v-html="icons.tiktok"></span>
                    <div class="settings-title">
                        <div>TikTok Live</div>
                        <small>@{{ state.username }}</small>
                    </div>
                    <nav class="tabs">
                        <button class="tab" :class="{ 'is-active': tab === 'rules' }" @click="tab = 'rules'">
                            <span class="btn-icon" v-html="icons.rules"></span>Quy tắc
                        </button>
                        <button class="tab" :class="{ 'is-active': tab === 'history' }" @click="tab = 'history'">
                            <span class="btn-icon" v-html="icons.history"></span>Lịch sử
                            <span v-if="state.history.length" class="tab-count">{{ state.history.length }}</span>
                        </button>
                    </nav>
                    <span class="chip" :class="'is-' + state.status">{{ STATUS_TEXT[state.status] ?? state.status }}</span>
                    <button class="icon-btn" title="Đóng (Esc)" @click="close" v-html="icons.close"></button>
                </header>

                <section class="settings-conn">
                    <button class="btn" :class="connected ? 'btn-ghost' : 'btn-primary'" @click="toggleConnection">
                        <span class="btn-icon" v-html="connected ? icons.unplug : icons.plug"></span>
                        {{ connected ? 'Ngắt kết nối' : 'Kết nối livestream' }}
                    </button>
                    <label class="switch">
                        <input type="checkbox" v-model="draft.autoConnect">
                        <span class="switch-track"></span>
                        Tự động kết nối khi vào trò chơi
                    </label>
                </section>

                <History v-if="tab === 'history'" />

                <section v-else class="rules">
                    <div class="rules-head">
                        <span>Quy tắc {{ draft.rules.length }}/{{ state.limits.maxRules }}</span>
                        <small v-if="state.giftsLoading && !state.gifts.length">Đang tải danh sách quà tặng…</small>
                        <small v-else-if="!state.gifts.length">Không tải được danh sách quà — bạn có thể tự nhập Gift ID</small>
                    </div>
                    <div v-if="!draft.rules.length" class="rules-empty">Chưa có quy tắc — nhấn "Thêm quy tắc" bên dưới</div>

                    <div v-for="(rule, i) in draft.rules" :key="rule.id" class="rule" :class="{ 'is-off': !rule.on }">
                        <div class="rule-row">
                            <label class="switch" title="Bật/tắt quy tắc này">
                                <input type="checkbox" v-model="rule.on">
                                <span class="switch-track"></span>
                            </label>
                            <Dropdown v-model="rule.type" :options="RULE_TYPES" @change="onTypeChange(rule)" />
                            <template v-if="rule.type === 'gift'">
                                <GiftPicker v-model="rule.giftId" />
                                <input v-model.trim="rule.giftId" class="rule-gift-id" placeholder="Gift ID">
                            </template>
                            <template v-else-if="rule.type === 'giftValue'">
                                <input type="number" v-model.number="rule.min" min="1" class="num">
                                <span class="unit">–</span>
                                <input type="number" v-model.number="rule.max" min="1" class="num">
                                <span class="unit">kim cương</span>
                            </template>
                            <template v-else-if="rule.type === 'like'">
                                <span class="unit">Mỗi</span>
                                <input type="number" v-model.number="rule.every" min="1" class="num">
                                <span class="unit">lượt thích</span>
                            </template>
                            <span class="rule-arrow" v-html="icons.arrow"></span>
                            <Dropdown v-model="rule.effect" :options="state.effects" class="rule-effect" placeholder="Chọn hiệu ứng" />
                        </div>
                        <div class="rule-row rule-row-sub">
                            <label class="field" title="Số lần tối đa cho mỗi sự kiện (ví dụ: gửi hoa hồng ×50)">
                                Tối đa <input type="number" v-model.number="rule.cap" min="1" :max="state.limits.maxCap" class="num"> lần/sự kiện
                            </label>
                            <label class="field" title="Thời gian chờ của quy tắc này">
                                Chờ <input type="number" v-model.number="rule.cd" min="0" max="600" class="num"> giây
                            </label>
                            <div class="spacer"></div>
                            <button class="icon-btn" title="Thử hiệu ứng" @click="test(rule)" v-html="icons.play"></button>
                            <button class="icon-btn is-danger" title="Xóa quy tắc" @click="removeRule(i)" v-html="icons.trash"></button>
                        </div>
                    </div>
                </section>

                <footer v-if="tab === 'rules'" class="settings-foot">
                    <button class="btn btn-ghost" :class="{ 'is-disabled': full }" @click="addRule">
                        <span class="btn-icon" v-html="icons.plus"></span>Thêm quy tắc
                    </button>
                    <div class="spacer"></div>
                    <span v-if="toast" class="toast" :class="'toast-' + toast.kind">{{ toast.text }}</span>
                    <span v-else-if="dirty" class="dirty">Chưa lưu</span>
                    <button class="btn btn-primary" @click="save">
                        <span class="btn-icon" v-html="icons.save"></span>Lưu
                    </button>
                </footer>
            </div>
        </div>
    `,
});
