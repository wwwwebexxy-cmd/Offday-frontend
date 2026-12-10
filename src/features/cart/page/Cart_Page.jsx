import React, { useEffect, useRef, useState } from "react";
import "../style/Cart.css";
import { AiOutlineDoubleRight } from "react-icons/ai";
import Cart_query from "../queries/Cart_query";
import { RemoveCart, saveQuantity, saveComboQuantity } from "../api/Cart_api";
import { Link, useNavigate } from "react-router-dom";
import showToast from "../../../utils/toast";
import { getImageUrl } from "../../../utils/imageUrl";
import { clearCouponApplication, isInactiveCouponError } from "../../coupon/couponState";
import DirhamAmount from "../../../components/DirhamAmount";
import { getProductDetailsPath } from "../../../utils/productUrl";
import { getComboCartDisplayItems } from "../utils/comboCartPresentation";

function Cart_page() {

    const navigate = useNavigate();

    const {
        data,
        isLoading,
        error,
        refetch
    } = Cart_query();

    const [cartItems, setCartItems] = useState([]);
    const [updatingComboId, setUpdatingComboId] = useState(null);
    const comboUpdatePending = useRef(false);

    const timers = useRef({});
    const inactiveCouponsNotified = useRef(new Set());

    useEffect(() => {

        if (data?.items) {

            const nextItems = (Array.isArray(data.items) ? data.items : []).map(item => ({

        id: item.id,

        product: item.product,

        variant: item.variant,

        variant_size: item.variant_size,

        name: item.product_name || "Unknown Product",

        image: item.product_image || "",

        color: item.color || "",

        size: item.size || "",

        unit_type: item.unit_type || "",

        price: Number(item.discounted_price ?? item.original_price ?? 0),
        discountedPrice: Number(item.discounted_price ?? item.original_price ?? 0),

        originalPrice: Number(item.original_price || 0),

        discount: Number(item.discount_amount || 0),

        totalPrice: Number(item.total_price ?? 0),

        couponCode: item.coupon_code || "",

        comboOfferTitles: Array.isArray(item.combo_offer_titles) ? item.combo_offer_titles : [],

        comboOfferDetails: Array.isArray(item.combo_offer_details) ? item.combo_offer_details : [],

        couponStatus: item.coupon_status || "",

        quantity: item.quantity || 1,

        stock: item.stock === null || item.stock === undefined ? null : Number(item.stock)
    }));

            nextItems.filter((item) => item.couponStatus === "COUPON_INACTIVE").forEach((item) => {
                clearCouponApplication(item.product, item.couponCode);
                const notificationKey = `${item.product}:${item.couponCode}`;
                if (!inactiveCouponsNotified.current.has(notificationKey)) {
                    inactiveCouponsNotified.current.add(notificationKey);
                    showToast.warning("This coupon is no longer active.");
                }
            });
            setCartItems(nextItems);

        }

    }, [data]);

    const updateQuantity = (id, quantity) => {

        setCartItems(prev =>
            prev.map(item => {

                if (item.id !== id)
                    return item;

                clearTimeout(
                    timers.current[id]
                );

                timers.current[id] = setTimeout(async () => {

                    try {

                        await saveQuantity(
                            id,
                            quantity
                        );

                        await refetch();

                    } catch (err) {
                        if (isInactiveCouponError(err)) {
                            const item = cartItems.find((cartItem) => cartItem.id === id);
                            clearCouponApplication(item?.product, item?.couponCode);
                            showToast.warning("This coupon is no longer active.");
                        }
                        console.log(err);

                    }

                }, 500);

                return {
                    ...item,
                    quantity
                };

            })
        );

    };

    const increaseQuantity = (id) => {

        const item = cartItems.find(
            item => item.id === id
        );

        if (!item) {
            return;
        }

        if (item.stock !== null && item.stock !== undefined && item.quantity >= Number(item.stock)) {

            showToast.error(
                `Only ${item.stock} item${item.stock > 1 ? "s" : ""} available in stock`
            );

            return;
        }

        const newQuantity = item.quantity + 1;

        setCartItems(prev =>
            prev.map(cart =>
                cart.id === id
                    ? {
                        ...cart,
                        quantity: newQuantity
                    }
                    : cart
            )
        );

        clearTimeout(timers.current[id]);

        timers.current[id] = setTimeout(async () => {

            try {

                await saveQuantity(
                    id,
                    newQuantity
                );

                await refetch();

            } catch (error) {

                if (isInactiveCouponError(error)) {
                    const latestItem = cartItems.find((cartItem) => cartItem.id === id);
                    clearCouponApplication(latestItem?.product, latestItem?.couponCode);
                    showToast.warning("This coupon is no longer active.");
                }

                showToast.error(
                    "Failed to update quantity"
                );

                console.log(error);

            }

        }, 500);

    };

    const decreaseQuantity = (id) => {

        const item = cartItems.find(
            i => i.id === id
        );

        if (!item)
            return;

        updateQuantity(
            id,
            Math.max(
                1,
                item.quantity - 1
            )
        );

    };

    const removeItem = async (id) => {

        try {

            await RemoveCart(id);

            showToast.success(
                "Item removed from cart"
            );

            await refetch();

        } catch (err) {

            console.log(err);

        }

    };

    const changeComboQuantity = async (entry, delta, removing = false) => {
        if (!entry || !delta || comboUpdatePending.current || (delta < 0 && !removing && entry.quantity <= 1)) return;
        comboUpdatePending.current = true;
        setUpdatingComboId(entry.id);
        try {
            await saveComboQuantity(entry, delta);
            await refetch();
            if (removing) showToast.success("Combo removed from bag");
        } catch (error) {
            console.log(error);
            showToast.error(error?.response?.data?.message || error?.message || "Could not update the combo quantity");
            await refetch();
        } finally {
            comboUpdatePending.current = false;
            setUpdatingComboId(null);
        }
    };

    const removeCombo = (entry) => changeComboQuantity(entry, -entry.quantity, true);

    const subtotal =
        Number(data?.subtotal || 0);

    const shipping =
        Number(data?.shipping || 0);

    const total =
        Number(data?.total || 0);
    const minimumSpendOffer = data?.minimum_spend_offer;
    const minimumSpendDiscount = Number(data?.minimum_spend_discount ?? minimumSpendOffer?.discount_amount ?? 0);
    const cartDisplayItems = getComboCartDisplayItems(cartItems);

    if (isLoading)
        return <p>Loading...</p>;

    if (error)
        return <p>Something went wrong</p>;

    return (
        <div className="checkout-page">

            <div
                className="toshop"
                style={{
                    paddingLeft: "10px"
                }}
            >
                <Link to="/shop">
                    Shop
                </Link>

                <AiOutlineDoubleRight />
            </div>

            <div className="checkout-container">

                <aside className="order-summary">

                    <h2>
                        Cart Items
                    </h2>

                    {
                        cartItems.length > 0
                            ? (

                                cartDisplayItems.map((entry) => {
                                    if (entry.type === "combo") {
                                        const [first, second] = entry.items;
                                        return (
                                            <div className="product product-combo" key={entry.id}>
                                                <div className="combo-cart-body">
                                                    <div className="combo-cart-pair">
                                                        <div className="combo-cart-product">
                                                            <img src={getImageUrl(first.image || first.product_image)} alt="" />
                                                            <strong>{first.name || first.product_name}</strong>
                                                            <small>{[first.color, first.size].filter(Boolean).join(" · ")}</small>
                                                        </div>
                                                        <span className="combo-cart-plus" aria-hidden="true">+</span>
                                                        <div className="combo-cart-product">
                                                            <img src={getImageUrl(second.image || second.product_image)} alt="" />
                                                            <strong>{second.name || second.product_name}</strong>
                                                            <small>{[second.color, second.size].filter(Boolean).join(" · ")}</small>
                                                        </div>
                                                    </div>
                                                    <div className="product-details combo-cart-offer-details">
                                                        <p className="cart-combo-label">COMBO OFFER</p>
                                                        <h4>{entry.offer.title || "Combo offer"}</h4>
                                                        <p>{entry.quantity} combo{entry.quantity === 1 ? "" : "s"}</p>
                                                        <div className="quantity-box">
                                                            <button aria-label="Decrease combo quantity" disabled={entry.quantity <= 1 || Boolean(updatingComboId)} onClick={() => changeComboQuantity(entry, -1)}>-</button>
                                                            <span>{entry.quantity}</span>
                                                            <button aria-label="Increase combo quantity" disabled={Boolean(updatingComboId)} onClick={() => changeComboQuantity(entry, 1)}>+</button>
                                                        </div>
                                                        <button className="cart_remove-btn" disabled={Boolean(updatingComboId)} onClick={() => removeCombo(entry)}>Remove combo</button>
                                                    </div>
                                                </div>
                                                <div className="cart-price cart-combo-price">
                                                    <span>Combo price</span>
                                                    <h5><DirhamAmount value={entry.totalPrice} /></h5>
                                                </div>
                                            </div>
                                        );
                                    }

                                    const cart = entry.item;
                                    return (
                                        <div className="product" key={cart.id}>
                                            <img
                                                src={getImageUrl(cart.image)}
                                                alt={cart.name}
                                                onClick={() => navigate(
                                                    getProductDetailsPath({ name: cart.name, id: cart.product }),
                                                    { state: { variantId: cart.variant, sizeId: cart.variant_size } },
                                                )}
                                            />
                                            <div className="product-details">
                                                <h4>{cart.name}</h4>
                                                {cart.couponStatus === "COUPON_INACTIVE" && <p className="coupon-inactive-warning" role="alert">This coupon is no longer active.</p>}
                                                <p>Color : {cart.color}</p>
                                                {cart.variant_size !== null && <p>{cart.unit_type || "Variant Option"} : {cart.size}</p>}
                                                <div className="quantity-box">
                                                    <button onClick={() => decreaseQuantity(cart.id)}>-</button>
                                                    <span>{cart.quantity}</span>
                                                    <button onClick={() => increaseQuantity(cart.id)}>+</button>
                                                </div>
                                                <button className="cart_remove-btn" onClick={() => removeItem(cart.id)}>Remove</button>
                                            </div>
                                            <div className="cart-price">
                                                {cart.originalPrice > cart.price && <del><DirhamAmount value={cart.originalPrice * cart.quantity} /></del>}
                                                <h5><DirhamAmount value={cart.totalPrice} /></h5>
                                            </div>
                                        </div>
                                    );
                                })
                            )
                            : (

                                <p>
                                    Cart is empty
                                </p>

                            )
                    }

                </aside>

                <div className="checkout-right">

                    <div className="sticky-summary">

                        <div className="Checkout_card">

                            <div className="price-row">

                                <span>
                                    Subtotal
                                </span>

                                <span>
                                    <DirhamAmount value={subtotal} />
                                </span>

                            </div>

                            {Number(data?.combo_discount || 0) > 0 && <p className="cart-combo-savings">Combo offer savings included: <DirhamAmount value={data.combo_discount} /></p>}

                            {minimumSpendOffer && <div className={`cart-minimum-spend-offer${minimumSpendOffer.qualified ? " is-unlocked" : ""}`} role="status">
                                {minimumSpendOffer.qualified
                                    ? <strong>{minimumSpendOffer.title} applied</strong>
                                    : <span>Spend <DirhamAmount value={minimumSpendOffer.remaining_amount} /> more to unlock {minimumSpendOffer.discount_type === "FIXED" ? <><DirhamAmount value={minimumSpendOffer.discount_value} /> off</> : `${Number(minimumSpendOffer.discount_value)}% off`} on orders over <DirhamAmount value={minimumSpendOffer.minimum_spend} />.</span>}
                            </div>}

                            {minimumSpendDiscount > 0 && <div className="price-row cart-minimum-spend-discount"><span>{minimumSpendOffer?.title || "Minimum spend offer"}</span><span>-<DirhamAmount value={minimumSpendDiscount} /></span></div>}

                            {shipping > 0 && (
                                <div className="price-row">

                                    <span>
                                        Shipping
                                    </span>

                                    <span>
                                        <DirhamAmount value={shipping} />
                                    </span>

                                </div>
                            )}

                            <div className="total-row">

                                <span>
                                    Total
                                </span>

                                <span>
                                    <DirhamAmount value={total} />
                                </span>

                            </div>

                            <button

                                className="continue-btn"

                                disabled={
                                    cartItems.length === 0
                                }

                                onClick={() =>
                                    navigate("/checkoutpage")
                                }

                            >
                                Proceed to Checkout

                            </button>

                        </div>

                    </div>

                </div>

            </div>

        </div>

    );

}

export default Cart_page;
