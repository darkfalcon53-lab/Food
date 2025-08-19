// Vercel Serverless Function: /api/meal (LogMeal version)
// Env vars required:
//   LOGMEAL_API_TOKEN = <your bearer token>
// Optional:
//   LOGMEAL_API_BASE = https://api.logmeal.es (or https://api.logmeal.com)
//   LOGMEAL_MODEL_VERSION = v0.9
export const config = { runtime: 'edge' };

export default async function handler(req) {
  try {
    if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
    const body = await req.json();
    const { imageBase64 } = body || {};
    if (!imageBase64) return new Response(JSON.stringify({ error: 'Missing imageBase64' }), { status: 400 });

    const token = process.env.LOGMEAL_API_TOKEN;
    if (!token) return new Response(JSON.stringify({ error: 'Server not configured: LOGMEAL_API_TOKEN' }), { status: 500 });

    const base = process.env.LOGMEAL_API_BASE || 'https://api.logmeal.es';
    const model = process.env.LOGMEAL_MODEL_VERSION || 'v0.9';

    // Prepare multipart form with the image blob
    const binary = Uint8Array.from(atob(imageBase64), c => c.charCodeAt(0));
    const blob = new Blob([binary], { type: 'image/jpeg' });
    const form = new FormData();
    form.append('image', blob, 'meal.jpg');

    // 1) Upload & segment+recognize dishes
    const segUrl = `${base}/v2/image/segmentation/complete/${model}`;
    const segRes = await fetch(segUrl, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: form
    });
    const segJson = await segRes.json();
    if (!segRes.ok) {
      return new Response(JSON.stringify({ error: 'LogMeal segmentation error', detail: segJson }), { status: segRes.status });
    }

    // Expect an imageId back
    const imageId = segJson.imageId || segJson.imageID || segJson.id || segJson?.result?.imageId;
    if (!imageId) {
      return new Response(JSON.stringify({ error: 'No imageId returned by LogMeal', detail: segJson }), { status: 502 });
    }

    // 2) Fetch complete intake info (dishes + nutrition)
    const intakeUrl = `${base}/v2/intake/${imageId}`;
    const intakeRes = await fetch(intakeUrl, { headers: { 'Authorization': `Bearer ${token}` } });
    const intakeJson = await intakeRes.json();
    if (!intakeRes.ok) {
      const fallback = normalizeFromSeg(segJson);
      if (fallback.items?.length) return new Response(JSON.stringify(fallback), { status: 200 });
      return new Response(JSON.stringify({ error: 'LogMeal intake fetch error', detail: intakeJson }), { status: intakeRes.status });
    }

    const normalized = normalizeFromIntake(intakeJson);
    return new Response(JSON.stringify(normalized), { status: 200 });

  } catch (err) {
    return new Response(JSON.stringify({ error: 'Unexpected server error', detail: `${err}` }), { status: 500 });
  }
}

// --- Helpers ---
function grams(val) {
  if (val == null) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeFromIntake(intake) {
  const items = [];
  let totalCarbs = 0;
  const dishes = intake?.dishes || intake?.intake?.dishes || intake?.result?.dishes || intake?.data?.dishes || [];
  for (const d of dishes) {
    const label = d?.name || d?.dish || d?.label || 'item';
    const g = grams(d?.quantity_g) ?? grams(d?.serving_size_g) ?? grams(d?.grams) ?? grams(d?.mass_g) ?? 100;
    const nut = d?.nutrition || d?.nutrients || d?.nutritional_info || d?.nutritionalInfo || {};
    const carbs =
      grams(nut?.carbohydrates_g) ??
      grams(nut?.carbs_g) ??
      grams(nut?.carbohydrates_total_g) ??
      grams(nut?.carbohydrate) ??
      grams(nut?.carb_g) ?? 0;

    const per100 = g && carbs ? (carbs / g) * 100 : (grams(nut?.carbohydrates_per_100g) ?? grams(nut?.carbs_per_100g) ?? 0);
    const per100g_carb_g = per100 ? Math.round(per100 * 10) / 10 : 0;
    const carbs_g = per100g_carb_g ? Math.round((per100g_carb_g * (g/100)) * 10) / 10 : Math.round(carbs * 10) / 10;

    items.push({ label, grams: g, carbs_g, per100g_carb_g });
    totalCarbs += carbs_g || 0;
  }

  if (!items.length) {
    const nut = intake?.nutrition || intake?.nutrients || intake?.nutritional_info || {};
    const carbs = grams(nut?.carbohydrates_g) ?? grams(nut?.carbs_g) ?? grams(nut?.carbohydrates_total_g) ?? 0;
    if (carbs) {
      items.push({ label: 'meal', grams: grams(nut?.mass_g) ?? 100, carbs_g: Math.round(carbs*10)/10, per100g_carb_g: 0 });
      totalCarbs = carbs;
    }
  }

  totalCarbs = Math.round(totalCarbs * 10) / 10;
  return { items, totals: { carbs_g: totalCarbs } };
}

function normalizeFromSeg(seg) {
  const items = [];
  let total = 0;
  const regions = seg?.recognition_results || seg?.segments || seg?.data || [];
  for (const r of regions) {
    const label = r?.name || r?.label || 'item';
    const g = grams(r?.quantity_g) ?? grams(r?.serving_size_g) ?? grams(r?.grams) ?? grams(r?.mass_g) ?? 100;
    const nut = r?.nutrition || r?.nutrients || r?.nutritional_info || {};
    const carbs = grams(nut?.carbohydrates_g) ?? grams(nut?.carbs_g) ?? grams(nut?.carbohydrates_total_g) ?? 0;
    const per100 = g && carbs ? (carbs / g) * 100 : (grams(nut?.carbohydrates_per_100g) ?? grams(nut?.carbs_per_100g) ?? 0);
    const per100g_carb_g = per100 ? Math.round(per100 * 10) / 10 : 0;
    const carbs_g = per100g_carb_g ? Math.round((per100g_carb_g * (g/100)) * 10) / 10 : Math.round(carbs * 10) / 10;
    items.push({ label, grams: g, carbs_g, per100g_carb_g });
    total += carbs_g || 0;
  }
  total = Math.round(total * 10) / 10;
  return { items, totals: { carbs_g: total } };
}
