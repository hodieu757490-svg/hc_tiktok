const RESOURCE = window.GetParentResourceName ? window.GetParentResourceName() : 'hc_tiktok';

export async function postNUI(name, data) {
    try {
        const res = await fetch(`https://${RESOURCE}/${name}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data ?? {}),
        });
        const text = await res.text();
        if (!text) return null;
        try { return JSON.parse(text); } catch { return text; }
    } catch (err) {
        console.error(`[NUI] postNUI ${name} failed`, err);
        return null;
    }
}
