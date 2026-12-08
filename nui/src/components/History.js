import { defineComponent, ref, computed, onUnmounted } from '../../vendor/vue.esm-browser.prod.js';
import { state, effectLabel } from '../store.js';
import { clearHistory, MAX_ENTRIES } from '../history.js';
import { icons } from '../icons.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};

const dayLabel = (day, today) => {
    if (day === today) return 'Hôm nay';
    if (day === today - DAY_MS) return 'Hôm qua';
    return new Date(day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
};

const time = (ts) => new Date(ts).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export default defineComponent({
    name: 'History',
    setup() {
        const search = ref('');
        const onlyHits = ref(false);
        const confirming = ref(false);
        let confirmTimer = null;

        // จัดกลุ่มตามวัน (history เรียงใหม่สุดก่อนอยู่แล้ว)
        const groups = computed(() => {
            const q = search.value.trim().toLowerCase();
            const today = startOfDay(Date.now());
            const out = [];
            let current = null;
            for (const row of state.history) {
                if (onlyHits.value && !row.hit) continue;
                if (q && !row.name.toLowerCase().includes(q) && !row.u.toLowerCase().includes(q)) continue;
                const day = startOfDay(row.ts);
                if (current?.day !== day) {
                    current = { day, label: dayLabel(day, today), rows: [] };
                    out.push(current);
                }
                current.rows.push(row);
            }
            return out;
        });

        const total = computed(() => groups.value.reduce((sum, group) => sum + group.rows.length, 0));

        const clear = () => {
            clearTimeout(confirmTimer);
            if (confirming.value) {
                confirming.value = false;
                return clearHistory();
            }
            confirming.value = true;
            confirmTimer = setTimeout(() => { confirming.value = false; }, 3000);
        };

        const hideImage = (e) => { e.target.style.visibility = 'hidden'; };

        onUnmounted(() => clearTimeout(confirmTimer));

        return { state, icons, search, onlyHits, confirming, groups, total, clear, hideImage, time, effectLabel, MAX_ENTRIES };
    },
    template: `
        <section class="history">
            <div class="history-tools">
                <input v-model="search" class="history-search" placeholder="Tìm tên người dùng">
                <label class="switch">
                    <input type="checkbox" v-model="onlyHits">
                    <span class="switch-track"></span>
                    Chỉ hiện sự kiện đã kích hoạt hiệu ứng
                </label>
            </div>

            <div class="history-list">
                <div v-if="!total" class="rules-empty">{{ state.history.length ? 'Không tìm thấy kết quả phù hợp' : 'Chưa có lịch sử' }}</div>
                <template v-for="group in groups" :key="group.day">
                    <div class="history-day">{{ group.label }}</div>
                    <div v-for="row in group.rows" :key="row.id" class="history-row">
                        <span class="history-time">{{ time(row.ts) }}</span>
                        <img v-if="row.avatar" class="history-avatar" :src="row.avatar" @error="hideImage">
                        <span v-else class="history-avatar"></span>
                        <div class="history-who">
                            <div>{{ row.name }}</div>
                            <small>@{{ row.u }}</small>
                        </div>
                        <div class="history-what">
                            <img v-if="row.img" class="alert-gift-img" :src="row.img" @error="hideImage">
                            <span>{{ row.text }}</span>
                            <b v-if="row.count > 1">×{{ row.count }}</b>
                        </div>
                        <div v-if="row.hit" class="history-effect">
                            <span class="alert-hit-arrow" v-html="icons.arrow"></span>
                            <span>{{ effectLabel(row.hit.effect) }}<b v-if="row.hit.n > 1"> ×{{ row.hit.n }}</b></span>
                        </div>
                        <div v-else class="history-effect is-none">—</div>
                    </div>
                </template>
            </div>

            <footer class="settings-foot">
                <span class="unit">{{ total }} mục · lưu tối đa {{ MAX_ENTRIES }} mục gần nhất</span>
                <div class="spacer"></div>
                <button class="btn btn-ghost" :class="{ 'is-danger': confirming }" @click="clear">
                    <span class="btn-icon" v-html="icons.trash"></span>
                    {{ confirming ? 'Nhấn lần nữa để xác nhận' : 'Xóa lịch sử' }}
                </button>
            </footer>
        </section>
    `,
});
