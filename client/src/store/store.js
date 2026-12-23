import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice";
import popupReducer from "./slices/popupSlice";
import cartReducer from "./slices/cartSlice";
import productReducer from "./slices/productSlice";
import orderReducer from "./slices/orderSlice";

const CART_KEY = "cart";

const loadCart = () => {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY));
    return Array.isArray(cart) ? cart.filter((item) => item?.product?.id && item.quantity > 0) : [];
  } catch {
    return [];
  }
};

export const store = configureStore({
  preloadedState: { cart: { cart: loadCart() } },
  reducer: {
    auth: authReducer,
    popup: popupReducer,
    cart: cartReducer,
    product: productReducer,
    order: orderReducer,
  },
});

// Keep the cart when the page is reloaded. Prices are always taken from the server at checkout.
let savedCart = store.getState().cart.cart;
store.subscribe(() => {
  const { cart } = store.getState().cart;
  if (cart === savedCart) return;
  savedCart = cart;
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    // Storage can be full or blocked; the cart still works until the page is closed.
  }
});
