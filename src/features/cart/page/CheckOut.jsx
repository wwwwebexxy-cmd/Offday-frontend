import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../../lib/ApiClient";
import "../style/Checkout.css";
import { getImageUrl } from "../../../utils/imageUrl";
import showToast from "../../../utils/toast";
import { GetcartProduct, saveComboQuantity } from "../api/Cart_api";
import { clearCouponApplication, isInactiveCouponError } from "../../coupon/couponState";
import DirhamAmount from "../../../components/DirhamAmount";
import {
    CHECKOUT_PAYMENT_METHOD,
    CHECKOUT_PAYMENT_OPTIONS,
} from "../checkoutOptions";
import { getComboCartDisplayItems } from "../utils/comboCartPresentation";
import MinimumSpendOffers from "../components/MinimumSpendOffers";

const Checkout = () => {

    const navigate = useNavigate();
    const ORDER_REQUEST_TIMEOUT = 35000;
    const emptyAddress = {
        full_name: "",
        phone: "",
        address_line: "",
        city: "",
        postal_code: "",
        country: "United Arab Emirates",
        emirate: "",
        is_default: false,
    };

    const [addresses, setAddresses] = useState([]);
    const [cartItems, setCartItems] = useState([]);
    const [selectedAddress, setSelectedAddress] = useState(null);
    const [showAddressForm, setShowAddressForm] = useState(false);
    const [addressDraft, setAddressDraft] = useState(emptyAddress);
    const [savingAddress, setSavingAddress] = useState(false);

    const [cartSummary, setCartSummary] = useState({
        subtotal: 0,
        shipping: 0,
        total: 0,
        discount: 0,
        comboDiscount: 0,
        minimumSpendOffers: [],
    });

    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [updatingComboId, setUpdatingComboId] = useState(null);
    const comboUpdatePending = useRef(false);
    const [checkoutError, setCheckoutError] = useState("");
    const cartDisplayItems = getComboCartDisplayItems(cartItems);
    const fetchAddresses = useCallback(async () => {

        try {

            const response = await client.get("addresses/");

            const nextAddresses = Array.isArray(response.data) ? response.data : [];
            setAddresses(nextAddresses);
            setSelectedAddress(nextAddresses[0]?.id ?? null);
            setShowAddressForm(nextAddresses.length === 0);

        } catch (error) {

            console.log(error);

        }

    }, []);

    const handleAddressDraftChange = (event) => {
        const { name, value } = event.target;
        setAddressDraft((current) => ({ ...current, [name]: value }));
    };

    const saveAddress = async (event) => {
        event.preventDefault();
        if (savingAddress || processing) return;

        setSavingAddress(true);
        setCheckoutError("");
        try {
            const response = await client.post("addresses/", addressDraft);
            const savedAddress = response.data;
            setAddresses((current) => [
                savedAddress,
                ...current.filter((address) => address.id !== savedAddress.id),
            ]);
            setSelectedAddress(savedAddress.id);
            setAddressDraft(emptyAddress);
            setShowAddressForm(false);
            showToast.success("Delivery address saved");
        } catch (error) {
            const responseData = error.response?.data || {};
            const validationMessage = Object.values(responseData)
                .flat()
                .filter((value) => typeof value === "string")
                .join(" ");
            const message = responseData.message || validationMessage || "Could not save this delivery address. Please try again.";
            setCheckoutError(message);
            showToast.error(message);
        } finally {
            setSavingAddress(false);
        }
    };

    const fetchCart = useCallback(async () => {

        try {

            const cartData = await GetcartProduct({ timeout: ORDER_REQUEST_TIMEOUT });

            const currentCart = cartData || {};
            const inactiveItems = (Array.isArray(currentCart.items) ? currentCart.items : []).filter((item) => item.coupon_status === "COUPON_INACTIVE");
            inactiveItems.forEach((item) => clearCouponApplication(item.product, item.coupon_code));

            setCartItems(currentCart.items || []);

            setCartSummary({
                subtotal: Number(currentCart.subtotal || 0),
                shipping: Number(currentCart.shipping || 0),
                total: Number(currentCart.total || 0),
                discount: Number(currentCart.discount || 0),
                comboDiscount: Number(currentCart.combo_discount || 0),
                minimumSpendOffers: Array.isArray(currentCart.minimum_spend_offers)
                    ? currentCart.minimum_spend_offers
                    : currentCart.minimum_spend_offer ? [currentCart.minimum_spend_offer] : [],
            });

            return currentCart;

        } catch (error) {

            console.log(error);
            setCheckoutError("Could not refresh your cart. Please try again.");
            return null;

        }

    }, []);

    const changeComboQuantity = async (entry, delta) => {
        if (comboUpdatePending.current || processing || (delta < 0 && entry.quantity <= 1)) return;
        comboUpdatePending.current = true;
        setUpdatingComboId(entry.id);
        try {
            await saveComboQuantity(entry, delta);
            await fetchCart();
            setCheckoutError("");
        } catch (error) {
            showToast.error(error?.response?.data?.message || error?.message || "Could not update the combo quantity");
            await fetchCart();
        } finally {
            comboUpdatePending.current = false;
            setUpdatingComboId(null);
        }
    };

    useEffect(() => {
        const loadCheckout = async () => {
            await Promise.all([
                fetchAddresses(),
                fetchCart()
            ]);

            setLoading(false);
        };

        loadCheckout();
    }, [fetchAddresses, fetchCart]);

    const placeOrder = async () => {

        if (processing || comboUpdatePending.current) return;

        if (!selectedAddress) {
            setCheckoutError("Add or select a delivery address before placing your order.");
            return;

        }

        try {

            setProcessing(true);
            setCheckoutError("");

            const latestCart = await fetchCart();
            if (!latestCart) {
                setProcessing(false);
                return;
            }

            const inactiveItems = (Array.isArray(latestCart.items) ? latestCart.items : []).filter((item) => item.coupon_status === "COUPON_INACTIVE");
            if (inactiveItems.length) {
                inactiveItems.forEach((item) => clearCouponApplication(item.product, item.coupon_code));
                setCheckoutError("This coupon is no longer active. Your cart has been updated.");
                showToast.warning("This coupon is no longer active. Your cart has been updated.");
                setProcessing(false);
                return;
            }

            const response = await client.post("place-order/", {
                address: selectedAddress,
                payment_method: CHECKOUT_PAYMENT_METHOD,
            }, { timeout: ORDER_REQUEST_TIMEOUT });
            showToast.success("Order placed. Payment is due on delivery.");
            navigate("/myorders", { state: { placedOrderId: response.data?.order_id } });

        } catch (error) {

            console.log(error);
            if (isInactiveCouponError(error)) {
                const responseData = error.response?.data || {};
                clearCouponApplication(null, responseData.coupon_code);
                setCheckoutError("This coupon is no longer active. Your cart has been updated.");
                showToast.warning("This coupon is no longer active. Your cart has been updated.");
                await fetchCart();
            } else {
                setCheckoutError(
                    error.response?.data?.message
                        || "We could not place your order. Please try again."
                );
            }

            setProcessing(false);

        }

    };

    if (loading) {

        return (

            <div className="checkout-loading">

                Loading...

            </div>

        );

    }
        return (

        <div className="offday-checkout">

            <div className="offday-checkout-header">

                <h1 className="offday-checkout-title">

                    Checkout

                </h1>

                <p className="offday-checkout-subtitle">

                    Add your delivery details and pay when your order arrives.

                </p>

                {checkoutError && <p className="coupon-inactive-warning" role="alert">{checkoutError}</p>}

            </div>

            <div className="offday-checkout-wrapper">

                <div className="offday-checkout-left">

                    <div className="offday-checkout-card">

                        <div className="offday-card-header">

                            <h2>

                                Delivery Address

                            </h2>

                            <button
                                type="button"
                                className="offday-add-address-btn"
                                aria-expanded={showAddressForm}
                                onClick={() => {
                                    setShowAddressForm((visible) => !visible);
                                    setCheckoutError("");
                                }}
                            >

                                {showAddressForm ? "Cancel" : "+ Add Address"}

                            </button>

                        </div>

                        {

                            addresses.length === 0 ?

                                <div className="offday-empty-box">

                                    <p>

                                        No address found

                                    </p>

                                </div>

                                :

                                addresses.map((address) => (

                                    <div
                                        key={address.id}
                                        className={`offday-address-card ${
                                            selectedAddress === address.id
                                                ? "active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            setSelectedAddress(address.id)
                                        }
                                    >

                                        <input
                                            type="radio"
                                            checked={
                                                selectedAddress === address.id
                                            }
                                            onChange={() =>
                                                setSelectedAddress(address.id)
                                            }
                                        />

                                        <div className="offday-address-info">

                                            <h4>

                                                {address.full_name}

                                            </h4>

                                            <p>

                                                {address.phone}

                                            </p>

                                            <p>

                                                {address.address_line}

                                            </p>

                                            <p>

                                                {address.city}{address.emirate ? `, ${address.emirate}` : ""},{" "}
                                                {address.postal_code}

                                            </p>

                                            <p>

                                                {address.country}

                                            </p>

                                        </div>

                                    </div>

                                ))

                        }

                        {showAddressForm && (
                            <form className="offday-address-form" onSubmit={saveAddress}>
                                <h3>Add a delivery address</h3>
                                <div className="offday-address-form-grid">
                                    <label>
                                        Full name
                                        <input name="full_name" value={addressDraft.full_name} onChange={handleAddressDraftChange} autoComplete="name" required />
                                    </label>
                                    <label>
                                        Phone number
                                        <input name="phone" type="tel" value={addressDraft.phone} onChange={handleAddressDraftChange} autoComplete="tel" required />
                                    </label>
                                    <label>
                                        City
                                        <input name="city" value={addressDraft.city} onChange={handleAddressDraftChange} autoComplete="address-level2" required />
                                    </label>
                                    <label>
                                        Emirate
                                        <input name="emirate" value={addressDraft.emirate} onChange={handleAddressDraftChange} autoComplete="address-level1" />
                                    </label>
                                    <label>
                                        Postal code
                                        <input name="postal_code" value={addressDraft.postal_code} onChange={handleAddressDraftChange} autoComplete="postal-code" required />
                                    </label>
                                    <label>
                                        Country
                                        <input name="country" value={addressDraft.country} onChange={handleAddressDraftChange} autoComplete="country-name" required />
                                    </label>
                                    <label className="offday-address-form-wide">
                                        Street address
                                        <textarea name="address_line" value={addressDraft.address_line} onChange={handleAddressDraftChange} autoComplete="street-address" required />
                                    </label>
                                </div>
                                <button className="offday-save-address-btn" type="submit" disabled={savingAddress}>
                                    {savingAddress ? "Saving address..." : "Save address"}
                                </button>
                            </form>
                        )}

                    </div>

                    <div className="offday-checkout-card">

                        <h2>

                            Payment Method

                        </h2>

                        <div className="offday-payment-card">

                            <div className="offday-payment-title">

                            Choose how to pay

                            </div>

                            {CHECKOUT_PAYMENT_OPTIONS.map((option) => (
                                <div className="offday-payment-option active" key={option.value}>
                                    <span>
                                        <strong>{option.title}</strong>
                                        <small>{option.description}</small>
                                    </span>
                                </div>
                            ))}

                        </div>

                    </div>

                </div>

                <div className="offday-checkout-right">

                    <div className="offday-checkout-card">

                        <h2>

                            Order Summary

                        </h2>

                        {

                            cartItems.length === 0 ?

                                <div className="offday-empty-box">

                                    <p>

                                        Your cart is empty

                                    </p>

                                </div>

                                :

                                cartDisplayItems.map((entry) => {
                                    if (entry.type === "combo") {
                                        return (
                                            <div key={entry.id} className="offday-summary-item offday-summary-combo-item">
                                                <div className="offday-summary-combo-pair">
                                                    {entry.items.map((item, index) => <div className="offday-summary-combo-entry" key={item.id}>
                                                        {index > 0 && <span className="offday-summary-combo-plus" aria-hidden="true">+</span>}
                                                        <div className="offday-summary-combo-product">
                                                            <img src={getImageUrl(item.product_image || item.image)} alt="" />
                                                            <strong>{item.product_name || item.name}</strong>
                                                            <small>{[item.color, item.size].filter(Boolean).join(" · ")}</small>
                                                        </div>
                                                    </div>)}
                                                </div>
                                                <div className="offday-summary-details">
                                                    <p className="cart-combo-label">COMBO OFFER</p>
                                                    <h4>{entry.offer.title || "Combo offer"}</h4>
                                                    <div className="offday-summary-combo-quantity">
                                                        <button type="button" aria-label="Decrease combo quantity" disabled={entry.quantity <= 1 || Boolean(updatingComboId) || processing} onClick={() => changeComboQuantity(entry, -1)}>−</button>
                                                        <span>Qty: {entry.quantity} combo{entry.quantity === 1 ? "" : "s"}</span>
                                                        <button type="button" aria-label="Increase combo quantity" disabled={Boolean(updatingComboId) || processing} onClick={() => changeComboQuantity(entry, 1)}>+</button>
                                                    </div>
                                                </div>
                                                <div className="offday-summary-price offday-summary-combo-price">
                                                    <span>Combo price</span>
                                                    <DirhamAmount value={entry.totalPrice} />
                                                </div>
                                            </div>
                                        );
                                    }

                                    const item = entry.item;
                                    return (
                                        <div key={item.id} className="offday-summary-item">
                                            <div className="offday-summary-image">
                                                <img src={getImageUrl(item.product_image || item.image)} alt={item.product_name || item.name} />
                                            </div>
                                            <div className="offday-summary-details">
                                                <h4>{item.product_name || item.name}</h4>
                                                {item.variant_size !== null && <p>{item.unit_type || "Variant Option"} : {item.size}</p>}
                                                <p>Color : {item.color}</p>
                                                {item.coupon_status === "COUPON_INACTIVE" && <p className="coupon-inactive-warning" role="alert">This coupon is no longer active.</p>}
                                                <p>Qty : {item.quantity}</p>
                                            </div>
                                            <div className="offday-summary-price"><DirhamAmount value={Number(item.totalPrice ?? item.total_price)} /></div>
                                        </div>
                                    );
                                })


                        }

                        <div className="offday-summary-total">
                                                        <div className="offday-summary-row">

                                <span className="offday-subtotal-label">

                                    <span>Subtotal</span>
                                    <small>Inclusive of 5% VAT</small>

                                </span>

                                <span>

                                            <DirhamAmount value={cartSummary.subtotal} />

                                </span>

                            </div>

                            {cartSummary.comboDiscount > 0 && <div className="offday-summary-row cart-combo-savings"><span>Combo offer savings included</span><span><DirhamAmount value={cartSummary.comboDiscount} /></span></div>}

                            <MinimumSpendOffers offers={cartSummary.minimumSpendOffers} discountRowClass="offday-summary-row" />

                            {/* <div className="offday-summary-row">

                                <span>

                                    Offer Discount

                                </span>

                                <span
                                    style={{
                                        color: "#1d9d55",
                                        fontWeight: "600",
                                    }}
                                >

                                    <DirhamAmount value={-cartSummary.discount} />

                                </span>

                            </div> */}

                            {cartSummary.shipping > 0 && (
                                <div className="offday-summary-row">

                                    <span>

                                        Shipping

                                    </span>

                                    <span>

                                        <DirhamAmount value={cartSummary.shipping} />

                                    </span>

                                </div>
                            )}

                            <div className="offday-summary-row">

                                <span>

                                    VAT (5%)

                                </span>

                                <span>

                                    Included

                                </span>

                            </div>

                            <div className="offday-summary-divider"></div>

                            <div className="offday-grand-total">

                                <div>

                                    <h3>

                                        Total

                                    </h3>

                                </div>

                                <h2>

                                            <DirhamAmount value={cartSummary.total} />

                                </h2>

                            </div>

                        </div>

                        <button
                            className="offday-checkout-btn"
                            onClick={placeOrder}
                            disabled={processing || savingAddress || Boolean(updatingComboId) || cartItems.length === 0 || !selectedAddress}
                        >

                            {

                                processing

                                    ?

                                    "Placing order..."

                                    :

                                    "Place order"

                            }

                        </button>

                        <p className="offday-payment-note">

                            Pay in cash when your order is delivered.

                        </p>

                    </div>

                </div>

            </div>

        </div>

    );

};

export default Checkout;
