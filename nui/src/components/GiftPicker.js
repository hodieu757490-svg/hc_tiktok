import { defineComponent, ref, computed, nextTick } from '../../vendor/vue.esm-browser.prod.js';
import { state } from '../store.js';
import { icons } from '../icons.js';

// ของขวัญมี ~700 ชิ้น → ไม่ใช้ <select> ต่อกติกา (DOM บวม) แต่เปิด dialog ค้นหาทีละอัน
export default defineComponent({
    name: 'GiftPicker',
    props: { modelValue: { type: String, default: '' } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
        const open = ref(false);
        const query = ref('');
        const search = ref(null);

        const selected = computed(() => state.giftMap[props.modelValue]);
        const results = computed(() => {
            const q = query.value.trim().toLowerCase();
            if (!q) return state.gifts;
            return state.gifts.filter((g) => g.id === q || g.name.toLowerCase().includes(q));
        });

        const show = async () => {
            query.value = '';
            open.value = true;
            await nextTick();
            search.value?.focus();
        };

        const pick = (gift) => {
            emit('update:modelValue', gift.id);
            open.value = false;
        };

        return { state, icons, open, query, search, selected, results, show, pick };
    },
    template: `
        <button type="button" class="gift-pick" :title="selected ? selected.name + ' · ID ' + selected.id : 'Chọn quà tặng'" @click="show">
            <template v-if="selected">
                <img v-if="selected.img" :src="selected.img" alt="" class="gift-pick-img">
                <span class="gift-pick-name">{{ selected.name }}</span>
                <span class="gift-pick-d">{{ selected.d }} kim cương</span>
            </template>
            <span v-else-if="modelValue" class="gift-pick-name">Gift ID {{ modelValue }}</span>
            <span v-else class="gift-pick-name is-placeholder">— Chọn quà tặng —</span>
        </button>
        <Teleport to="body">
            <div v-if="open" class="gift-dialog-backdrop" @click.self="open = false">
                <div class="gift-dialog" tabindex="-1" @keydown.esc.stop="open = false">
                    <header class="gift-dialog-head">
                        <span>Chọn quà tặng</span>
                        <input ref="search" v-model="query" class="gift-search" placeholder="Tìm theo tên hoặc Gift ID">
                        <button class="icon-btn" title="Đóng (Esc)" @click="open = false" v-html="icons.close"></button>
                    </header>
                    <div v-if="!state.gifts.length" class="gift-empty">
                        {{ state.giftsLoading ? 'Đang tải danh sách quà tặng…' : 'Không tải được danh sách quà — hãy nhập Gift ID vào ô bên cạnh' }}
                    </div>
                    <div v-else-if="!results.length" class="gift-empty">Không tìm thấy quà tặng "{{ query }}"</div>
                    <div v-else class="gift-grid">
                        <button v-for="g in results" :key="g.id" type="button" class="gift-tile"
                            :class="{ 'is-active': g.id === modelValue }" :title="g.name + ' · ID ' + g.id" @click="pick(g)">
                            <img :src="g.img" alt="" loading="lazy">
                            <span class="gift-tile-name">{{ g.name }}</span>
                            <span class="gift-tile-d">{{ g.d }} kim cương</span>
                        </button>
                    </div>
                </div>
            </div>
        </Teleport>
    `,
});
