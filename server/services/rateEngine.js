const db = require('../db');

/**
 * Detect zone from pincode
 */
function detectZone(pincode) {
  if (!pincode) return null;
  const area = db.prepare(`
    SELECT za.*, z.code as zone_code, z.name as zone_name
    FROM zone_areas za
    JOIN zones z ON za.zone_id = z.id
    WHERE za.pincode = ?
  `).get(pincode.toString().trim());

  if (area) {
    return {
      zone_id: area.zone_id,
      zone_code: area.zone_code,
      zone_name: area.zone_name,
      area_name: area.area_name,
      city: area.city
    };
  }

  // Fallback pattern matching if direct pincode is not mapped
  const fallbackZone = db.prepare('SELECT id, code, name FROM zones ORDER BY created_at ASC LIMIT 1').get();
  if (fallbackZone) {
    return {
      zone_id: fallbackZone.id,
      zone_code: fallbackZone.code,
      zone_name: fallbackZone.name + ' (Default Assigned)',
      area_name: `Area ${pincode}`,
      city: 'Metro'
    };
  }

  return null;
}

/**
 * Core Rate Calculation Engine
 */
function calculateDeliveryCharge({
  pickup_pincode,
  drop_pincode,
  length_cm,
  width_cm,
  height_cm,
  actual_weight_kg,
  order_type = 'B2C',
  payment_type = 'PREPAID'
}) {
  const length = parseFloat(length_cm) || 0;
  const width = parseFloat(width_cm) || 0;
  const height = parseFloat(height_cm) || 0;
  const actualWeight = parseFloat(actual_weight_kg) || 0;

  if (length <= 0 || width <= 0 || height <= 0 || actualWeight <= 0) {
    throw new Error('Package dimensions and actual weight must be greater than zero');
  }

  // 1. Detect Pickup and Drop Zones
  const pickupZone = detectZone(pickup_pincode);
  const dropZone = detectZone(drop_pincode);

  if (!pickupZone) {
    throw new Error(`Pickup pincode ${pickup_pincode} is not serviceable in system zones`);
  }
  if (!dropZone) {
    throw new Error(`Drop pincode ${drop_pincode} is not serviceable in system zones`);
  }

  const isInterZone = pickupZone.zone_id !== dropZone.zone_id;

  // 2. Calculate Volumetric & Chargeable Weight
  // Formula: (Length x Width x Height) / 5000
  const volumetricWeightKg = Number(((length * width * height) / 5000).toFixed(2));
  const chargeableWeightKg = Number(Math.max(actualWeight, volumetricWeightKg).toFixed(2));

  // 3. Fetch Rate Card for B2B or B2C
  const rateCard = db.prepare('SELECT * FROM rate_cards WHERE order_type = ?').get(order_type.toUpperCase());
  if (!rateCard) {
    throw new Error(`Rate card configuration for order type '${order_type}' not found`);
  }

  // 4. Calculate Base and Weight Charges
  const baseRate = isInterZone ? rateCard.inter_zone_base_rate : rateCard.intra_zone_base_rate;
  const perKgRate = isInterZone ? rateCard.inter_zone_per_kg_rate : rateCard.intra_zone_per_kg_rate;

  const baseCharge = Number(baseRate.toFixed(2));
  const rawWeightCharge = chargeableWeightKg * perKgRate;
  const weightCharge = Number(rawWeightCharge.toFixed(2));

  let subtotal = baseCharge + weightCharge;

  // Apply Minimum Charge Floor if subtotal is below minimum
  if (subtotal < rateCard.min_charge) {
    subtotal = rateCard.min_charge;
  }
  subtotal = Number(subtotal.toFixed(2));

  // 5. Calculate COD Surcharge
  let codSurcharge = 0;
  if (payment_type.toUpperCase() === 'COD') {
    const flatFee = rateCard.cod_surcharge_flat || 0;
    const pctFee = (subtotal * (rateCard.cod_surcharge_pct || 0)) / 100;
    codSurcharge = Number((flatFee + pctFee).toFixed(2));
  }

  const totalCharge = Number((subtotal + codSurcharge).toFixed(2));

  return {
    pickup_zone: pickupZone,
    drop_zone: dropZone,
    is_inter_zone: isInterZone,
    length_cm: length,
    width_cm: width,
    height_cm: height,
    actual_weight_kg: actualWeight,
    volumetric_weight_kg: volumetricWeightKg,
    chargeable_weight_kg: chargeableWeightKg,
    billed_weight_reason: volumetricWeightKg > actualWeight ? 'VOLUMETRIC' : 'ACTUAL',
    order_type: order_type.toUpperCase(),
    payment_type: payment_type.toUpperCase(),
    base_charge: baseCharge,
    weight_charge: weightCharge,
    subtotal: subtotal,
    cod_surcharge: codSurcharge,
    total_charge: totalCharge,
    applied_rate_card: {
      order_type: rateCard.order_type,
      intra_zone_base_rate: rateCard.intra_zone_base_rate,
      intra_zone_per_kg_rate: rateCard.intra_zone_per_kg_rate,
      inter_zone_base_rate: rateCard.inter_zone_base_rate,
      inter_zone_per_kg_rate: rateCard.inter_zone_per_kg_rate,
      min_charge: rateCard.min_charge,
      cod_surcharge_flat: rateCard.cod_surcharge_flat,
      cod_surcharge_pct: rateCard.cod_surcharge_pct
    }
  };
}

module.exports = {
  detectZone,
  calculateDeliveryCharge
};
