import { defineComponent, computed } from '../../vendor/vue.esm-browser.prod.js';
import { state, effectLabel } from '../store.js';
import { icons } from '../icons.js';

const STATUS_TEXT = {
    connecting: 'Đang kết nối…',
    reconnecting: 'Đang kết nối lại…',
    live: 'LIVE',
    offline: 'Chưa bắt đầu livestream',
    ended: 'Livestream đã kết thúc',
    ratelimited: 'Kết nối bị giới hạn, vui lòng chờ',
    error: 'Không thể kết nối TikTok',
    replaced: 'Đã được kết nối từ nơi khác',
};

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const formatCount = (n) => (n < 10000 ? n.toLocaleString('en-US') : compact.format(n));

export default defineComponent({
    name: 'Overlay',
    setup() {
        const visible = computed(() => STATUS_TEXT[state.status] !== undefined);
        const likeGoals = computed(() => state.settings.rules
            .filter((r) => r.on && r.type === 'like')
            .map((r) => ({
                id: r.id,
                every: r.every,
                count: state.likes[r.id] || 0,
                label: effectLabel(r.effect),
            })));
        const viewers = computed(() => (state.status === 'live' && state.viewers !== null ? formatCount(state.viewers) : null));
        const hideImage = (e) => { e.target.style.display = 'none'; };
        return { state, icons, visible, likeGoals, viewers, effectLabel, hideImage, STATUS_TEXT };
    },
    template: `
        <div v-if="visible" class="overlay">
            <div class="hud">
                <div class="hud-status" :class="'is-' + state.status">
                    <span class="hud-logo" v-html="icons.tiktok"></span>
                    <span>{{ STATUS_TEXT[state.status] }}</span>
                    <span v-if="viewers !== null" class="hud-viewers" :title="state.viewers + ' người đang xem'">
                        <span class="hud-viewers-icon" v-html="icons.eye"></span>{{ viewers }}
                    </span>
                    <span v-if="state.queue.length" class="hud-queue">Hàng đợi {{ state.queue.length }}</span>
                </div>
                <div v-if="state.playing" class="hud-playing">
                    <span class="hud-playing-icon" v-html="icons.play"></span>
                    <span>{{ effectLabel(state.playing.effect) }}<b v-if="state.playing.n > 1"> ×{{ state.playing.n }}</b></span>
                    <small v-if="state.playing.by">{{ state.playing.by }}</small>
                </div>
                <div v-for="goal in likeGoals" :key="goal.id" class="hud-goal">
                    <div class="hud-goal-head">
                        <span class="hud-goal-icon" v-html="icons.heart"></span>
                        <span>{{ goal.count }} / {{ goal.every }}</span>
                        <span class="hud-goal-effect">{{ goal.label }}</span>
                    </div>
                    <div class="hud-goal-bar"><div :style="{ width: (goal.count / goal.every * 100) + '%' }"></div></div>
                </div>
            </div>

            <transition-group name="alert" tag="div" class="alerts">
                <div v-for="alert in state.alerts" :key="alert.id" class="alert" :class="'alert-' + alert.kind">
                    <img v-if="alert.avatar" class="alert-avatar" :src="alert.avatar" @error="hideImage">
                    <div class="alert-body">
                        <div class="alert-name">{{ alert.name }}</div>
                        <div class="alert-text">
                            <img v-if="alert.img" class="alert-gift-img" :src="alert.img" @error="hideImage">
                            <span>{{ alert.text }}</span>
                            <b v-if="alert.count > 1"> ×{{ alert.count }}</b>
                        </div>
                    </div>
                    <div v-if="alert.hit" class="alert-hit">
                        <span class="alert-hit-arrow" v-html="icons.arrow"></span>
                        <span>{{ effectLabel(alert.hit.effect) }}<b v-if="alert.hit.n > 1"> ×{{ alert.hit.n }}</b></span>
                    </div>
                </div>
            </transition-group>
        </div>
    `,
});
