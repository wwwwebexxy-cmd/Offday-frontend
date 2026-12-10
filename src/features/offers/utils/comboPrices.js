const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function comboSelectionPrice(variant, unit = null) {
    const selection = variant?.price_type === "multiple" ? unit : variant;
    if (!selection || selection.price == null) return null;
    return {
        original: money(selection.price),
        current: money(selection.discounted_price ?? selection.price),
    };
}

export function lowestComboProductPrice(product) {
    const prices = (product?.variants || []).flatMap((variant) => {
        if (variant.price_type === "multiple") {
            return (variant.sizes || [])
                .filter((unit) => Number(unit.stock) > 0)
                .map((unit) => comboSelectionPrice(variant, unit))
                .filter(Boolean);
        }
        return Number(variant.stock) > 0 ? [comboSelectionPrice(variant)].filter(Boolean) : [];
    });
    return prices.sort((left, right) => left.current - right.current)[0] || null;
}

export function comboBundlePrices(offer, prices) {
    if (!Array.isArray(prices) || prices.length < 2 || prices.some((price) => !price)) return null;
    const oldTotal = money(prices.reduce((total, price) => total + (price.original ?? price.current), 0));
    const currentTotal = money(prices.reduce((total, price) => total + price.current, 0));
    const offerTotal = offer?.discount_type === "PERCENTAGE"
        ? money(currentTotal * (1 - Number(offer.discount_percentage || 0) / 100))
        : Math.min(currentTotal, money(offer?.combo_price ?? currentTotal));
    return { oldTotal, offerTotal };
}

export const comboPairPrices = (offer, firstPrice, secondPrice) => comboBundlePrices(offer, [firstPrice, secondPrice]);
