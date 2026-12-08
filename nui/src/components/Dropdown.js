import { defineComponent, ref, computed, nextTick, onUnmounted } from '../../vendor/vue.esm-browser.prod.js';
import { icons } from '../icons.js';

const GAP = 4;  // ระยะเมนูจากปุ่ม
const EDGE = 8; // ระยะห่างขอบจอขั้นต่ำ

// ใช้แทน <select> (popup ของ native select แต่งให้ตรง theme ไม่ได้)
// เมนู teleport ไป body: ไม่โดน .rules (overflow) ตัด และไม่จางตาม .rule.is-off
// listener ปิดเมนู (คลิกข้างนอก / scroll / resize) ผูกเฉพาะตอนเปิดอยู่
export default defineComponent({
    name: 'Dropdown',
    inheritAttrs: false, // class ที่ส่งมาไปลงที่ปุ่ม (component มี 2 root: ปุ่ม + Teleport)
    props: {
        modelValue: { type: String, default: '' },
        options: { type: Array, required: true }, // [{ id, label }]
        placeholder: { type: String, default: '—' },
    },
    emits: ['update:modelValue', 'change'],
    setup(props, { emit }) {
        const open = ref(false);
        const active = ref(-1);
        const trigger = ref(null);
        const menu = ref(null);
        const pos = ref({});

        const current = computed(() => props.options.find((o) => o.id === props.modelValue));

        const scrollActive = () => nextTick(() => {
            menu.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });
        });

        const onPointer = (e) => {
            if (trigger.value?.contains(e.target) || menu.value?.contains(e.target)) return;
            close();
        };
        const onScroll = (e) => {
            if (menu.value?.contains(e.target)) return;
            close();
        };

        const bind = () => {
            document.addEventListener('pointerdown', onPointer, true);
            window.addEventListener('scroll', onScroll, true);
            window.addEventListener('resize', close);
        };
        const unbind = () => {
            document.removeEventListener('pointerdown', onPointer, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', close);
        };

        function close() {
            if (!open.value) return;
            open.value = false;
            unbind();
        }

        // วางใต้ปุ่ม ถ้าข้างล่างไม่พอและข้างบนกว้างกว่า → เปิดขึ้นบน
        const show = async () => {
            if (open.value || !props.options.length) return;
            const r = trigger.value.getBoundingClientRect();
            pos.value = { left: `${r.left}px`, top: `${r.bottom + GAP}px`, minWidth: `${r.width}px`, visibility: 'hidden' };
            active.value = Math.max(0, props.options.findIndex((o) => o.id === props.modelValue));
            open.value = true;
            bind();
            await nextTick();
            const m = menu.value;
            if (!m) return;
            const below = innerHeight - r.bottom - GAP - EDGE;
            const above = r.top - GAP - EDGE;
            // offsetHeight ถูก cap ด้วย max-height ใน CSS แล้ว — ล็อกความสูงจริงไว้ ไม่ให้ขยายเกินที่คำนวณ
            const down = m.offsetHeight <= below || below >= above;
            const height = Math.min(m.offsetHeight, down ? below : above);
            const left = Math.max(EDGE, Math.min(r.left, innerWidth - EDGE - m.offsetWidth));
            pos.value = {
                left: `${left}px`,
                top: `${down ? r.bottom + GAP : r.top - GAP - height}px`,
                minWidth: `${r.width}px`,
                maxHeight: `${height}px`,
            };
            scrollActive();
        };

        const toggle = () => (open.value ? close() : show());

        const select = (option) => {
            close();
            if (option.id === props.modelValue) return;
            emit('update:modelValue', option.id);
            emit('change', option.id);
        };

        const move = (step) => {
            const n = props.options.length;
            active.value = (active.value + step + n) % n;
            scrollActive();
        };

        const onKey = (e) => {
            switch (e.key) {
                case 'ArrowDown':
                case 'ArrowUp':
                    e.preventDefault();
                    if (!open.value) return show();
                    return move(e.key === 'ArrowDown' ? 1 : -1);
                case 'Enter':
                case ' ':
                    e.preventDefault(); // กันปุ่มยิง click ซ้ำ
                    if (!open.value) return show();
                    if (props.options[active.value]) select(props.options[active.value]);
                    return;
                case 'Escape':
                    if (!open.value) return; // ปิดอยู่ = ปล่อยให้ Settings ปิดหน้าต่าง
                    e.stopPropagation();
                    return close();
                case 'Tab':
                    return close();
            }
        };

        onUnmounted(unbind);

        return { icons, open, active, trigger, menu, pos, current, toggle, select, onKey };
    },
    template: `
        <button ref="trigger" type="button" class="dd" :class="{ 'is-open': open }" v-bind="$attrs"
            aria-haspopup="listbox" :aria-expanded="open" @click="toggle" @keydown="onKey" @keyup.space.prevent>
            <span class="dd-value">
                <span v-for="o in options" :key="o.id" class="dd-sizer" aria-hidden="true">{{ o.label }}</span>
                <span class="dd-current" :class="{ 'is-placeholder': !current }">{{ current ? current.label : placeholder }}</span>
            </span>
            <span class="dd-caret" v-html="icons.chevron"></span>
        </button>
        <Teleport to="body">
            <ul v-if="open" ref="menu" class="dd-menu" role="listbox" :style="pos" @mousedown.prevent>
                <li v-for="(o, i) in options" :key="o.id" role="option" class="dd-item"
                    :class="{ 'is-active': i === active, 'is-selected': o.id === modelValue }"
                    :aria-selected="o.id === modelValue" @mouseenter="active = i" @click="select(o)">
                    {{ o.label }}
                    <span v-if="o.id === modelValue" class="dd-check" v-html="icons.check"></span>
                </li>
            </ul>
        </Teleport>
    `,
});
