"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { completeSignOut } from "@/lib/clear-auth";


if (typeof window !== "undefined" && !(window as any).__gcashInterceptorInstalled) {
  (window as any).__gcashInterceptorInstalled = true;
  const __origFetch = window.fetch.bind(window);
  (window as any).fetch = (input: any, init?: any) => {
    try {
      if (init?.body && typeof init.body === "string" && init.body.includes("farmer-confirm-gcash")) {
        const __r = (window as any).__gcashRef;
        const __img = (window as any).__gcashImage;
        if (__r || __img) {
          const __p = JSON.parse(init.body);
          if (__r) __p.reference = __r;
          if (__img) __p.proof_base64 = __img;
          init = { ...init, body: JSON.stringify(__p) };
        }
      }
    } catch (_) {}
    return __origFetch(input, init);
  };
}
// ==================== TYPES ====================
type Product = {
  id: number;
  name: string;
  farmer: string;
  farmerId?: string | null;
  location?: string | null;
  category: string;
  price: number;
  stock: number;
  status?: string;
  image: string;
  freshnessInfo: string;
  createdAt?: string;
};

type CartItem = Product & { quantity: number };

type OrderItem = {
  productId: number | string;
  productName: string;
  price: number;
  quantity: number;
  subtotal: number;
};

type Order = {
  id: string;
  date: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  paymentMethod: string;
  deliveryMethod: string;
  items: OrderItem[];
  total_amount: number;
  status: string;
  farmerId?: string;
  orderCode?: string;
  deliveryStatus?: string;
  paymentStatus?: string;
  gcashAcceptedAt?: string | null;
  proofImageUrl?: string | null;
  confirmedReceived?: boolean;
};

type UserRole = "buyer" | "farmer";

type AccountUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

type FarmerToolTab = "sell" | "listings" | "health" | "orders" | "payment";

type FarmerProduct = {
  id: number | string;
  name?: string | null;
  category?: string | null;
  price?: number | string | null;
  stock?: number | string | null;
  farmer_id?: string | null;
  status?: string | null;
  archived_at?: string | null;
  image?: string | null;
  image_url?: string | null;
  description?: string | null;
  freshness_info?: string | null;
  location?: string | null;
  created_at?: string | null;
};

type FarmerOrder = {
  id: string;
  order_code?: string | null;
  user_id?: string | null;
  farmer_id?: string | null;
  shipping_name?: string | null;
  email?: string | null;
  shipping_phone?: string | null;
  shipping_address?: string | null;
  status?: string | null;
  delivery_status?: string | null;
  payment_status?: string | null;
  gcash_accepted_at?: string | null;
  payment_method?: string | null;
  total_amount?: number | string | null;
  proof_image_url?: string | null;
  delivery_proof_url?: string | null;
  order_items?: Array<{
    product_name?: string | null;
    quantity?: number | string | null;
    price?: number | string | null;
    subtotal?: number | string | null;
  }>;
  created_at?: string | null;
};

type HealthLog = {
  id: string;
  user_id?: string | null;
  disease_name?: string | null;
  result?: string | null;
  confidence_score?: number | string | null;
  confidence?: number | string | null;
  temperature?: number | string | null;
  temp?: number | string | null;
  weather_condition?: string | null;
  weather?: string | null;
  location?: string | null;
  image_url?: string | null;
  captured_at?: string | null;
  created_at?: string | null;
};

type WeatherData = {
  location: string;
  temperature: number;
  condition: string;
  description: string;
  humidity: number;
  windSpeed: number;
  rainChance: number | null;
  updatedAt: string | null;
  timeZone: string | null;
  fetchedAt: string;
};

type FarmerNotice = {
  id: string;
  title: string;
  message: string;
  tone: "warning" | "danger" | "info" | "success";
};



const PHP_SYMBOL = "\u20B1";

function formatMoney(value: number | string | null | undefined) {
  return Number(value || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function mapBuyerOrder(row: Record<string, unknown>): Order {
  const rawItems = Array.isArray(row.order_items)
    ? row.order_items as Record<string, unknown>[]
    : [];
  return {
    id: String(row.id || ""),
    date: String(row.created_at || ""),
    fullName: String(row.shipping_name || "Customer"),
    email: String(row.email || ""),
    phone: String(row.shipping_phone || ""),
    address: String(row.shipping_address || ""),
    city: String(row.city || ""),
    postalCode: String(row.postal_code || ""),
    paymentMethod: String(row.payment_method || ""),
    deliveryMethod: String(row.delivery_method || ""),
    items: rawItems.map((item) => ({
      productId: (item.product_id as number | string | undefined) || "unknown",
      productName: String(item.product_name || "Product"),
      price: Number(item.price || 0),
      quantity: Number(item.quantity || 0),
      subtotal: Number(item.subtotal || 0),
    })),
    total_amount: Number(row.total_amount || 0),
    status: String(row.status || "Pending"),
    farmerId: row.farmer_id ? String(row.farmer_id) : undefined,
    orderCode: row.order_code ? String(row.order_code) : undefined,
    deliveryStatus: String(row.delivery_status || row.status || "Pending"),
    paymentStatus: String(row.payment_status || "Unpaid"),
    gcashAcceptedAt: row.gcash_accepted_at ? String(row.gcash_accepted_at) : null,
    proofImageUrl: row.proof_image_url
      ? String(row.proof_image_url)
      : row.delivery_proof_url
        ? String(row.delivery_proof_url)
        : null,
    confirmedReceived: row.confirmed_received === true,
  };
}

function formatDate(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

function getDiseaseName(log: HealthLog) {
  return log.disease_name || log.result || "Unknown Result";
}

function getConfidence(log: HealthLog) {
  const raw = log.confidence_score ?? log.confidence;
  if (raw === null || raw === undefined) return "N/A";
  const value = Number(raw);
  if (Number.isNaN(value)) return String(raw);
  if (value <= 1) return `${(value * 100).toFixed(1)}%`;
  return `${value.toFixed(1)}%`;
}

function getTemperature(log: HealthLog) {
  const raw = log.temperature ?? log.temp;
  if (raw === null || raw === undefined) return "N/A";
  const value = Number(raw);
  if (Number.isNaN(value)) return String(raw);
  return `${value.toFixed(1)}°C`;
}

function isUsefulLocation(value?: string | null) {
  const location = String(value || "").trim();
  const normalized = location.toLowerCase();
  if (!location) return false;
  return !["n/a", "unknown", "local farm", "farm pickup", "no location"].includes(normalized);
}

function formatWeatherTime(value?: string | null) {
  if (!value) return "Not updated yet";
  return value;
}

function statusTone(status?: string | null) {
  const value = String(status || "").toLowerCase();
  if (value.includes("completed") || value.includes("delivered") || value.includes("paid") || value.includes("received") || value.includes("available")) {
    return "border-green-200 bg-green-50 text-green-700";
  }
  if (value.includes("cancel") || value.includes("rejected")) {
    return "border-red-200 bg-red-50 text-red-700";
  }
  if (value.includes("pending") || value.includes("confirmed") || value.includes("preparing") || value.includes("shipped")) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-gray-200 bg-gray-50 text-gray-600";
}

function nextFarmerOrderAction(status?: string | null, paymentMethod?: string | null, paymentStatus?: string | null) {
  if ((status || "").toLowerCase() === "pending" && (paymentMethod || "").toLowerCase() === "gcash" && (paymentStatus || "").toLowerCase() === "paid") {
    return { next: "Preparing", label: "Mark as preparing" };
  }
  switch ((status || "").toLowerCase()) {
    case "pending": return { next: "Confirmed", label: "Accept order" };
    case "confirmed": return { next: "Preparing", label: "Mark as preparing" };
    case "preparing": return { next: "Shipped", label: "Mark as shipped" };
    default: return null;
  }
}

export default function HomePage() {
  const router = useRouter();

  const [currentView, setCurrentView] = useState<"home" | "shop" | "checkout" | "orders" | "about">("home");
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const checkoutFarmerId = cart[0]?.farmerId ? String(cart[0].farmerId) : "";
  const [checkoutGcashAvailable, setCheckoutGcashAvailable] = useState<boolean | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All Categories");
  const [sortBy, setSortBy] = useState("Default");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register" | "reset">("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    fullName: "", email: "", phone: "", address: "", city: "", postalCode: "", paymentMethod: "Cash on Delivery", deliveryMethod: "Delivery",
  });
  const [authForm, setAuthForm] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [loadingOrder, setLoadingOrder] = useState(false);
const [confirmingReceivedOrderId, setConfirmingReceivedOrderId] = useState("");

 const [farmerToolsOpen, setFarmerToolsOpen] = useState(false);

const [farmerTab, setFarmerTab] =
  useState<FarmerToolTab>("sell");

const [farmerProducts, setFarmerProducts] =
  useState<FarmerProduct[]>([]);

const [farmerOrders, setFarmerOrders] =
  useState<FarmerOrder[]>([]);
const [expandedFarmerOrderId, setExpandedFarmerOrderId] =
  useState<string>("");
const [savingFarmerOrderId, setSavingFarmerOrderId] =
  useState<string>("");
const [farmerGcashNumber, setFarmerGcashNumber] = useState("");
const [farmerGcashQr, setFarmerGcashQr] = useState("");
const [savingGcash, setSavingGcash] = useState(false);
const [gcashDetailsOrderId, setGcashDetailsOrderId] = useState("");
const gcashDetailsOrderIdRef = useRef("");
const notifiedGcashPaymentIdsRef = useRef(new Set<string>());
const [gcashDetails, setGcashDetails] = useState<{ farmerName: string; number: string; qr: string; amount: number } | null>(null);
const [gcashPaymentModalOrderId, setGcashPaymentModalOrderId] = useState("");
const [paymentActionOrderId, setPaymentActionOrderId] = useState("");
const [cancellingOrderId, setCancellingOrderId] = useState("");
const [selectedDeliveryProof, setSelectedDeliveryProof] =
  useState<File | null>(null);
const [deliveryProofPreviewUrl, setDeliveryProofPreviewUrl] = useState("");

useEffect(() => {
  if (!selectedDeliveryProof) {
    setDeliveryProofPreviewUrl("");
    return;
  }
  const previewUrl = URL.createObjectURL(selectedDeliveryProof);
  setDeliveryProofPreviewUrl(previewUrl);
  return () => URL.revokeObjectURL(previewUrl);
}, [selectedDeliveryProof]);

useEffect(() => {
  let active = true;
  if (!checkoutFarmerId || account?.role !== "buyer") {
    setCheckoutGcashAvailable(null);
    return () => { active = false; };
  }
  setCheckoutGcashAvailable(null);
  void supabase.rpc("farmer_has_gcash_details", { p_farmer_id: checkoutFarmerId }).then(({ data, error }) => {
    if (active) setCheckoutGcashAvailable(!error && data === true);
  });
  return () => { active = false; };
}, [checkoutFarmerId, account?.id, account?.role]);

useEffect(() => {
  if (checkoutForm.paymentMethod === "GCash" && checkoutGcashAvailable !== true) {
    setCheckoutForm((previous) => ({
      ...previous,
      paymentMethod: previous.deliveryMethod === "Delivery" ? "Cash on Delivery" : "Cash on Pickup",
    }));
  }
}, [checkoutForm.deliveryMethod, checkoutForm.paymentMethod, checkoutGcashAvailable]);

const [healthLogs, setHealthLogs] =
  useState<HealthLog[]>([]);

const [farmerLoading, setFarmerLoading] =
  useState(false);

const [savingProduct, setSavingProduct] =
  useState(false);
  const [restockingProductId, setRestockingProductId] =
  useState<string | null>(null);
const [editingProductId, setEditingProductId] = useState<string | null>(null);
const [editingProductStock, setEditingProductStock] = useState<number | null>(null);
const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
const [scanImage, setScanImage] = useState<File | null>(null);
const [scanPreview, setScanPreview] = useState("");
const [scanLoading, setScanLoading] = useState(false);
const [scanResult, setScanResult] = useState("");
const scanInputRef = useRef<HTMLInputElement>(null);

/* PRODUCT IMAGE SELECTED FROM PC */
const [selectedProductImage, setSelectedProductImage] =
  useState<File | null>(null);

const [weather, setWeather] =
  useState<WeatherData | null>(null);

const [weatherLoading, setWeatherLoading] =
  useState(false);

const [weatherError, setWeatherError] =
  useState("");

const [sellForm, setSellForm] = useState({
  name: "",
  category: "Fresh Lettuce",
  price: "",
  stock: "",
  description: "",
  imageUrl: "",
  location: "",
});

  const isFarmer = account?.role === "farmer";

  // ==================== EFFECTS ====================
  useEffect(() => {
    loadProducts();
    const savedCart = localStorage.getItem("letusplant-cart");
    if (savedCart) setCart(JSON.parse(savedCart));

    async function checkSession() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  // IMPORTANT: Skip redirect on reset password page
  if (window.location.pathname === '/reset-password') {
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("full_name, email, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    await completeSignOut(supabase);
    setAccount(null);
    if (profileError) showNotification("Unable to verify your account profile.");
    return;
  }

  const role = String(profile.role || "buyer").toLowerCase();

  if (role === "admin") {
    router.push("/admin");
    return;
  }
  if (role !== "buyer" && role !== "farmer") {
    await supabase.auth.signOut();
    setAccount(null);
    showNotification("Invalid account role.");
    return;
  }

  setAccount({
    id: user.id,
    name: profile.full_name || user.user_metadata?.full_name || (role === "farmer" ? "Farmer" : "Buyer"),
    email: profile.email || user.email || "",
    role: role as UserRole,
  });

  if (role === "farmer") {
    setFarmerToolsOpen(true);
    setCart([]);
    localStorage.removeItem("letusplant-cart");
  }
}
    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setAccount(null);
        setFarmerToolsOpen(false);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    if (isFarmer) {
      localStorage.removeItem("letusplant-cart");
      return;
    }
    localStorage.setItem("letusplant-cart", JSON.stringify(cart));
  }, [cart, isFarmer]);

  useEffect(() => {
    if (account) {
      setCheckoutForm((prev) => ({
        ...prev,
        fullName: prev.fullName || account.name,
        email: prev.email || account.email,
      }));
      if (account.role === "buyer") {
        loadOrders();
      } else {
        setOrders([]);
        setCart([]);
        localStorage.removeItem("letusplant-cart");
        loadFarmerToolsData(account.id);
      }
    } else {
      setOrders([]);
      setFarmerProducts([]);
      setFarmerOrders([]);
      setHealthLogs([]);
    }
  }, [account]);

  useEffect(() => {
    if (!account?.id) return;
    let active = true;
    const ownerColumn = account.role === "farmer" ? "farmer_id" : "user_id";
    const refreshOrderRows = async () => {
      const { data, error } = await supabase.from("orders")
        .select("*, order_items(*)")
        .eq(ownerColumn, account.id)
        .order("created_at", { ascending: false });
      if (!active || error || !data) return;
      if (account.role === "farmer") {
        setFarmerOrders(data as FarmerOrder[]);
      } else {
        const mapped = data.map((row) => mapBuyerOrder(row as Record<string, unknown>));
        setOrders(mapped);
      }
    };
    const channel = supabase.channel(`order-status-${account.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "orders",
        filter: `${ownerColumn}=eq.${account.id}`,
      }, () => void refreshOrderRows())
      .subscribe();
    const timer = window.setInterval(() => void refreshOrderRows(), 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [account?.id, account?.role]);

  useEffect(() => {
    if (isFarmer && (currentView === "checkout" || currentView === "orders")) {
      setCurrentView("shop");
    }
  }, [currentView, isFarmer]);

  // ==================== IMPROVED WEATHER LOADING ====================
  useEffect(() => {
    if (!isFarmer || !account?.id) {
      setWeather(null);
      setWeatherError("");
      return;
    }

    // Load immediately
    void loadFarmerWeather(false);

    // Auto refresh every 5 minutes
    const intervalId = window.setInterval(() => {
      void loadFarmerWeather(false);
    }, 5 * 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, [account?.id, isFarmer]);

  // ==================== FUNCTIONS ====================
  async function loadProducts() {
    try {
      const res = await fetch("/api?type=products");
      const json = await res.json();
      if (json.success) setProducts(json.data);
    } catch (e) {
      console.error("Failed to load products:", e);
    }
  }

  async function loadOrders() {
    if (!account?.id) return;
    try {
      const { data, error } = await supabase.from("orders")
        .select("*, order_items(*)")
        .eq("user_id", account.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const mapped = (data || []).map((row) => mapBuyerOrder(row as Record<string, unknown>));
      setOrders(mapped);
    } catch (error) {
      console.error("Failed to load orders:", error);
      showNotification(error instanceof Error ? error.message : "Failed to load orders.");
    }
  }

  async function confirmBuyerOrderReceived(order: Order) {
    if (!account || account.role !== "buyer" || confirmingReceivedOrderId) return;
    if (!order.status.toLowerCase().includes("delivered") && !(order.deliveryStatus || "").toLowerCase().includes("delivered")) {
      showNotification("You can confirm receipt after the order is marked Delivered.");
      return;
    }
    setConfirmingReceivedOrderId(order.id);
    try {
      const { data: updated, error } = await supabase.from("orders")
        .update({
          status: "Completed",
          delivery_status: "Received",
          payment_status: "Paid",
          confirmed_received: true,
          received_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("user_id", account.id)
        .eq("status", order.status)
        .select("id, farmer_id, order_code")
        .maybeSingle();
      if (error) throw error;
      if (!updated) throw new Error("This order could not be confirmed. Refresh and try again.");

      if (updated.farmer_id) {
        const { error: notificationError } = await supabase.from("notifications").insert({
          user_id: updated.farmer_id,
          order_id: order.id,
          title: "Order Received",
          message: `The buyer confirmed receiving order ${updated.order_code || order.orderCode || order.id}.`,
          type: "confirm_received",
          is_read: false,
        });
        if (notificationError) console.warn("Farmer receipt notification could not be created:", notificationError.message);
      }
      showNotification("Order marked as received. Thank you!");
      await loadOrders();
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not confirm this order.");
    } finally {
      setConfirmingReceivedOrderId("");
    }
  }

 async function loadFarmerWeather(showError = true) {
  if (!isFarmer) return;
  setWeatherLoading(true);
  setWeatherError("");
  setWeather(null);

  try {
    if (!navigator.geolocation) {
      throw new Error("Location unavailable. This browser cannot access device location.");
    }
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      });
    }).catch(() => {
      throw new Error("Location unavailable. Allow location access and try again.");
    });
    const params = new URLSearchParams({
      latitude: String(position.coords.latitude),
      longitude: String(position.coords.longitude),
    });
    const response = await fetch(`/api/weather?${params.toString()}`, { cache: "no-store" });
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Unable to load live weather.");
    }

    setWeather(result.data as WeatherData);
    setWeatherError("");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unable to load live weather.";
    setWeatherError(errorMessage);
    if (showError && !errorMessage.toLowerCase().includes("location unavailable")) showNotification(errorMessage);
  } finally {
    setWeatherLoading(false);
  }
}

  async function loadFarmerToolsData(farmerId = account?.id) {
    if (!farmerId) return;
    setFarmerLoading(true);
    try {
      const [productsResult, ordersResult, logsResult, gcashResult] = await Promise.all([
        supabase.from("products").select("*").eq("farmer_id", farmerId).order("created_at", { ascending: false }),
        supabase.from("orders").select("*, order_items(*)").eq("farmer_id", farmerId).order("created_at", { ascending: false }),
        supabase.from("diagnostic_logs").select("*").eq("user_id", farmerId).order("created_at", { ascending: false }),
        supabase.from("users").select("gcash_number, gcash_qr_data_url").eq("id", farmerId).maybeSingle(),
      ]);
      if (productsResult.error) throw new Error(productsResult.error.message);
      if (ordersResult.error) throw new Error(ordersResult.error.message);
      if (logsResult.error) throw new Error(logsResult.error.message);
      if (gcashResult.error) throw new Error(gcashResult.error.message);
      setFarmerProducts((productsResult.data as FarmerProduct[]) || []);
      setFarmerOrders((ordersResult.data as FarmerOrder[]) || []);
      setHealthLogs((logsResult.data as HealthLog[]) || []);
      setFarmerGcashNumber(String(gcashResult.data?.gcash_number || ""));
      setFarmerGcashQr(String(gcashResult.data?.gcash_qr_data_url || ""));
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Failed to load farmer tools data.");
    } finally {
      setFarmerLoading(false);
    }
  }

  async function refreshFarmerOrders(farmerId: string) {
    const { data, error } = await supabase.from("orders")
      .select("*, order_items(*)")
      .eq("farmer_id", farmerId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    setFarmerOrders((data || []) as FarmerOrder[]);
  }

  function handleGcashQrFile(file: File | null) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 300 * 1024) {
      showNotification("Choose a PNG, JPG, or WEBP GCash QR image under 300 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setFarmerGcashQr(String(reader.result || ""));
    reader.onerror = () => showNotification("Could not read the QR image.");
    reader.readAsDataURL(file);
  }

  async function saveFarmerGcash() {
    if (!account || account.role !== "farmer") return;
    const number = farmerGcashNumber.replace(/[\s-]/g, "");
    if (!/^(09\d{9}|\+639\d{9})$/.test(number)) { showNotification("Enter a valid Philippine GCash number."); return; }
    if (!farmerGcashQr.startsWith("data:image/")) { showNotification("Choose your GCash QR image."); return; }
    setSavingGcash(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api?type=save-farmer-gcash", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
        body: JSON.stringify({ number, qr: farmerGcashQr }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Could not save GCash details.");
      setFarmerGcashNumber(number);
      showNotification("GCash details saved.");
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not save GCash details.");
    } finally { setSavingGcash(false); }
  }

  async function showGcashPaymentDetails(order: Pick<Order, "id">) {
    if (gcashDetailsOrderIdRef.current === order.id) return;
    gcashDetailsOrderIdRef.current = order.id;
    setGcashDetailsOrderId(order.id);
    setGcashDetails(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(`/api?type=gcash-payment-details&orderId=${encodeURIComponent(order.id)}`, {
        headers: { Authorization: `Bearer ${session?.access_token || ""}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Could not load GCash details.");
      setGcashDetails(result.data);
      if (!notifiedGcashPaymentIdsRef.current.has(order.id)) {
        notifiedGcashPaymentIdsRef.current.add(order.id);
        showNotification("Payment details loaded. Send the exact amount shown, then report your payment.");
      }
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not load GCash details.");
      gcashDetailsOrderIdRef.current = "";
      setGcashDetailsOrderId("");
    }
  }

  async function openGcashPayment(order: Pick<Order, "id">) {
    setGcashPaymentModalOrderId(order.id);
    await showGcashPaymentDetails(order);
  }

  async function updateGcashPayment(orderId: string, action: "buyer-mark-gcash-sent" | "farmer-confirm-gcash") {
    setPaymentActionOrderId(orderId);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(`/api?type=${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
        body: JSON.stringify({ orderId }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || result.message || "Could not update GCash payment.");
      if (account?.role === "buyer") await loadOrders();
      if (account?.role === "farmer") await refreshFarmerOrders(account.id);
      showNotification(action === "buyer-mark-gcash-sent" ? "Farmer notified. Waiting for payment confirmation." : "Payment confirmed. The order is confirmed and ready to prepare.");
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not update GCash payment.");
    } finally { setPaymentActionOrderId(""); }
  }

  function canCancelUnpaidOrder(order: Order) {
    const status = String(order.status || "").trim().toLowerCase();
    const paymentStatus = String(order.paymentStatus || "Unpaid").trim().toLowerCase();
    const unpaidStatuses = ["unpaid", "to be agreed in person", "gcash", "cash on delivery", "cash on pickup"];
    return !["cancelled", "canceled"].includes(status) && unpaidStatuses.includes(paymentStatus);
  }

  async function cancelUnpaidOrder(order: Order) {
    if (!account || account.role !== "buyer" || cancellingOrderId) return;
    if (!canCancelUnpaidOrder(order)) {
      showNotification("This order can only be cancelled before you submit or complete payment.");
      return;
    }
    const orderLabel = order.orderCode || order.id.slice(0, 8).toUpperCase();
    if (!window.confirm(`Cancel order #${orderLabel}? Continue only if you have not sent the GCash payment or paid the farmer. Transfers made outside this website cannot be reversed here.`)) return;
    setCancellingOrderId(order.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api?type=buyer-cancel-unpaid-order", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
        body: JSON.stringify({ orderId: order.id }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Could not cancel this order.");
      await Promise.all([loadOrders(), loadProducts()]);
      showNotification("Unpaid order cancelled. Product stock was returned to the farmer.");
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not cancel this order.");
    } finally {
      setCancellingOrderId("");
    }
  }

  async function updateFarmerOrderStatus(order: FarmerOrder, status: string) {
    if (!account || account.role !== "farmer" || savingFarmerOrderId) return;
    if (order.payment_method === "GCash" && order.payment_status !== "Paid") {
      showNotification("Confirm the GCash payment first. The transfer must be verified before processing this order.");
      return;
    }
    if (nextFarmerOrderAction(order.status, order.payment_method, order.payment_status)?.next !== status) {
      showNotification("This order status changed. Refresh and use the next available step.");
      return;
    }
    setSavingFarmerOrderId(order.id);
    try {
      const { data: updated, error } = await supabase.from("orders")
        .update({ status, delivery_status: status, updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("farmer_id", account.id)
        .eq("status", order.status || "Pending")
        .select("id, user_id, order_code")
        .maybeSingle();
      if (error) throw error;
      if (!updated) throw new Error("This order could not be updated. Refresh and try again.");

      setFarmerOrders((previous) => previous.map((item) => item.id === order.id
        ? { ...item, status, delivery_status: status }
        : item));
      if (updated.user_id) {
        const { error: notificationError } = await supabase.from("notifications").insert({
          user_id: updated.user_id,
          order_id: order.id,
          title: "Order Update",
          message: `Your order ${updated.order_code || order.order_code || order.id} is now ${status}.`,
          type: "delivery_update",
          is_read: false,
        });
        if (notificationError) console.warn("Buyer notification could not be created:", notificationError.message);
      }
      showNotification(`Order status updated to ${status}.`);
      try { await refreshFarmerOrders(account.id); }
      catch (refreshError) { console.warn("Order saved; refresh failed:", refreshError); }
    } catch (error) {
      showNotification(error instanceof Error ? error.message : "Could not update this order.");
    } finally {
      setSavingFarmerOrderId("");
    }
  }

  async function submitFarmerDeliveryProof(order: FarmerOrder) {
    if (!account || account.role !== "farmer" || !selectedDeliveryProof || savingFarmerOrderId) return;
    if (order.proof_image_url || order.delivery_proof_url) {
      showNotification("Delivery proof is already saved for this order.");
      setSelectedDeliveryProof(null);
      return;
    }
    if ((order.status || "").toLowerCase() !== "shipped") {
      showNotification("Mark this order as Shipped before submitting delivery proof.");
      return;
    }
    if (!selectedDeliveryProof.type.startsWith("image/")) {
      showNotification("Choose a photo file for delivery proof.");
      return;
    }
    if (selectedDeliveryProof.size > 10 * 1024 * 1024) {
      showNotification("Choose a photo smaller than 10 MB.");
      return;
    }

    setSavingFarmerOrderId(order.id);
    let uploadedPath = "";
    try {
      const extension = selectedDeliveryProof.name.split(".").pop()?.toLowerCase() || "jpg";
      uploadedPath = `${account.id}/${order.id}-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("delivery-proofs")
        .upload(uploadedPath, selectedDeliveryProof, {
          upsert: false,
          contentType: selectedDeliveryProof.type || "image/jpeg",
        });
      if (uploadError) throw new Error(`Photo upload failed: ${uploadError.message}`);

      const proofUrl = supabase.storage.from("delivery-proofs").getPublicUrl(uploadedPath).data.publicUrl;
      const { data: updated, error } = await supabase.from("orders")
        .update({
          proof_image_url: proofUrl,
          delivery_proof_url: proofUrl,
          status: "Delivered",
          delivery_status: "Delivered",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("farmer_id", account.id)
        .eq("status", order.status || "Shipped")
        .is("proof_image_url", null)
        .is("delivery_proof_url", null)
        .select("id, user_id, order_code")
        .maybeSingle();
      if (error) throw error;
      if (!updated) throw new Error("The photo uploaded, but the order could not be updated.");

      setFarmerOrders((previous) => previous.map((item) => item.id === order.id
        ? { ...item, status: "Delivered", delivery_status: "Delivered", proof_image_url: proofUrl, delivery_proof_url: proofUrl }
        : item));
      if (updated.user_id) {
        const { error: notificationError } = await supabase.from("notifications").insert({
          user_id: updated.user_id,
          order_id: order.id,
          title: "Order Delivered",
          message: `Your order ${updated.order_code || order.order_code || order.id} has been marked as delivered.`,
          type: "delivery_update",
          is_read: false,
        });
        if (notificationError) console.warn("Buyer delivery notification could not be created:", notificationError.message);
      }
      setSelectedDeliveryProof(null);
      showNotification("Delivery photo submitted. The buyer can now see the proof and status.");
      try { await refreshFarmerOrders(account.id); }
      catch (refreshError) { console.warn("Proof saved; order refresh failed:", refreshError); }
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from("delivery-proofs").remove([uploadedPath]).catch(() => undefined);
      }
      showNotification(error instanceof Error ? error.message : "Could not submit delivery proof.");
    } finally {
      setSavingFarmerOrderId("");
    }
  }

  async function handleFarmerScan() {
    if (!scanImage || !account?.id) {
      showNotification("Choose a clear lettuce photo first.");
      return;
    }
    setScanLoading(true);
    setScanResult("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session expired. Please sign in again.");
      const form = new FormData();
      form.set("image", scanImage);
      // Capture scan-time GPS and weather. Never reuse location from an older scan or listing.
      try {
        if (!navigator.geolocation) throw new Error("Device location is unavailable.");
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000,
          });
        });
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        form.set("location", `GPS ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);

        const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) });
        const weatherResponse = await fetch(`/api/weather?${params.toString()}`, { cache: "no-store" });
        const weatherResult = await weatherResponse.json();
        if (weatherResponse.ok && weatherResult.success && weatherResult.data) {
          const scanWeather = weatherResult.data as WeatherData;
          if (isUsefulLocation(scanWeather.location) && scanWeather.location !== "Location name unavailable") {
            form.set("location", scanWeather.location.trim());
          }
          if (scanWeather.condition?.trim()) form.set("weather_condition", scanWeather.condition.trim());
          if (Number.isFinite(scanWeather.temperature)) form.set("temperature", String(scanWeather.temperature));
        }
      } catch (metadataError) {
        // Continue saving the scan if location permission or weather is unavailable.
        console.info("Scan-time location/weather was not recorded:", metadataError);
      }
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: form,
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "The disease scan failed.");
      setScanResult(`${result.disease_name} · ${(Number(result.confidence_score) * 100).toFixed(1)}% confidence`);
      setScanImage(null);
      setScanPreview("");
      if (scanInputRef.current) scanInputRef.current.value = "";
      await loadFarmerToolsData(account.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to scan this photo.";
      setScanResult(message);
    } finally {
      setScanLoading(false);
    }
  }

  const filteredProducts = useMemo(() => {
    let data = [...products];
    if (search.trim()) data = data.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
    if (category !== "All Categories") data = data.filter((p) => p.category === category);
    if (sortBy === "Price: Low to High") data.sort((a, b) => a.price - b.price);
    else if (sortBy === "Price: High to Low") data.sort((a, b) => b.price - a.price);
    return data;
  }, [products, search, category, sortBy]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shipping = checkoutForm.deliveryMethod === "Delivery" && cart.length > 0 ? 50 : 0;
  const total = subtotal + shipping;

  const farmerRevenue = farmerOrders.reduce((sum, order) => {
    const status = String(order.status || "").toLowerCase();
    if (status.includes("cancel")) return sum;
    return sum + Number(order.total_amount || 0);
  }, 0);
  const farmerPendingOrders = farmerOrders.filter((order) => String(order.status || "").toLowerCase() === "pending").length;
  const latestHealthLog = healthLogs[0];

  const farmerNotices = useMemo<FarmerNotice[]>(() => {
    const notices: FarmerNotice[] = [];
    if (!weather) {
      notices.push({
        id: "weather-unavailable",
        title: "Weather Advisory",
        message: weatherLoading ? "Loading live weather data..." : weatherError || "Live weather data is not available yet.",
        tone: "info",
      });
      return notices;
    }
    const weatherText = `${weather.condition} ${weather.description}`.toLowerCase();
    if (weather.humidity >= 75) notices.push({ id: "humidity", title: "High Humidity", message: "High humidity detected. Monitor lettuce leaves for fungal disease symptoms.", tone: "warning" });
    if (weatherText.includes("rain")) notices.push({ id: "rain", title: "Rain Advisory", message: "Rain is detected. Avoid unnecessary watering and check farm drainage.", tone: "info" });
    if (weatherText.includes("cloud")) notices.push({ id: "cloudy", title: "Cloudy Conditions", message: "Cloudy conditions today. Inspect leaves for prolonged moisture.", tone: "info" });
    if (weather.temperature >= 30) notices.push({ id: "heat", title: "High Temperature", message: "High temperature detected. Water during cooler hours and monitor heat stress.", tone: "warning" });
    if (notices.length === 0) notices.push({ id: "stable", title: "Weather Conditions Stable", message: "Current weather conditions are stable. Continue normal crop monitoring.", tone: "success" });
    return notices;
  }, [weather, weatherError, weatherLoading]);

  function addToCart(product: Product) {
    if (isFarmer) {
      showNotification("Farmer accounts can view products but cannot buy.");
      return;
    }
    if (Number(product.stock) <= 0) {
      showNotification("This product is out of stock.");
      return;
    }
    const currentFarmerIds = new Set(cart.map((item) => item.farmerId).filter(Boolean));
    if (product.farmerId && currentFarmerIds.size > 0 && !currentFarmerIds.has(product.farmerId)) {
      showNotification("Please checkout products from one farmer at a time.");
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) => item.id === product.id ? { ...item, quantity: Math.min(item.quantity + 1, product.stock) } : item);
      }
      return [...prev, { ...product, quantity: 1 }];
    });
    showNotification(`Added ${product.name} to cart`);
  }

  function updateQuantity(
  productId: number,
  delta: number
) {
  setCart((prev) =>
    prev
      .map((item) => {
        if (item.id !== productId) {
          return item;
        }

        const newQuantity =
          Math.max(
            0,
            Math.min(
              item.quantity + delta,
              item.stock
            )
          );

        return {
          ...item,
          quantity: newQuantity,
        };
      })
      .filter(
        (item) => item.quantity > 0
      )
  );
}

  function showNotification(msg: string, tone: "success" | "error" = "success") {
    setMessageTone(tone);
    setMessage(msg);
    setTimeout(() => setMessage(""), 4200);
  }

  function getFriendlyAuthMessage(messageValue: string) {
    const lower = messageValue.toLowerCase();
    if (lower.includes("invalid login credentials")) return "Invalid email or password. Please check your credentials.";
    if (lower.includes("already registered") || lower.includes("user already registered") || lower.includes("already exists") || lower.includes("duplicate")) return "This email is already registered. Please log in instead.";
    if (lower.includes("email not confirmed")) return "Please confirm your email before logging in.";
    return messageValue;
  }

  async function handleLogout() {
    await completeSignOut(supabase);
    setAccount(null);
    setFarmerToolsOpen(false);
    setFarmerProducts([]);
    setFarmerOrders([]);
    setHealthLogs([]);
    setWeather(null);
    setWeatherError("");
    showNotification("Logged out successfully");
    setCurrentView("home");
    window.location.replace("/");
  }

  async function handleResetRequest() {
    const email = authForm.email.trim();
    if (!email) {
      showNotification("Please enter your email first.");
      return;
    }
    setAuthLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      showNotification(getFriendlyAuthMessage(error.message));
    } else {
      showNotification("Password reset link sent! Check your inbox.");
      setAuthOpen(false);
      setAuthForm({ firstName: "", lastName: "", email: "", password: "" });
    }
    setAuthLoading(false);
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (authMode === "reset") {
      await handleResetRequest();
      return;
    }
    const firstName = authForm.firstName.trim();
    const lastName = authForm.lastName.trim();
    const cleanName = `${firstName} ${lastName}`.trim();
    const cleanEmail = authForm.email.trim();
    const cleanPassword = authForm.password;
    if (!cleanEmail || !cleanPassword) {
      showNotification("Email and password required.");
      return;
    }
    if (authMode === "register" && (!firstName || !lastName)) {
      showNotification("Enter both your first name and last name.");
      return;
    }
    if (authMode === "register" && cleanPassword.length < 6) {
      showNotification("Password must be at least 6 characters.");
      return;
    }
    setAuthLoading(true);
    const normalizedEmail = cleanEmail.toLowerCase();

    if (authMode === "register") {
      const { data: emailProfile } = await supabase
        .from("users")
        .select("id")
        .ilike("email", normalizedEmail)
        .maybeSingle();
      if (emailProfile) {
        showNotification("This email is already registered. Please log in instead.");
        setAuthLoading(false);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: cleanPassword,
        options: { data: { full_name: cleanName, role: "buyer" } },
      });
      if (error) {
        showNotification(getFriendlyAuthMessage(error.message));
        setAuthLoading(false);
        return;
      }
      if (!data.user) {
        showNotification("Registration failed. Please try again.");
        setAuthLoading(false);
        return;
      }
      const { error: profileError } = await supabase.from("users").insert([
        { id: data.user.id, full_name: cleanName, email: normalizedEmail, role: "buyer" },
      ]);
      if (profileError) {
        showNotification(getFriendlyAuthMessage(profileError.message));
        setAuthLoading(false);
        return;
      }
      setAccount({ id: data.user.id, name: cleanName, email: normalizedEmail, role: "buyer" });
      setAuthOpen(false);
      setAuthForm({ firstName: "", lastName: "", email: "", password: "" });
      showNotification("Welcome to GreenGuard AI!");
      setAuthLoading(false);
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password: cleanPassword });
    if (error) {
      showNotification(getFriendlyAuthMessage(error.message));
      setAuthLoading(false);
      return;
    }
    if (!data.user) {
      showNotification("Login failed. Please try again.");
      setAuthLoading(false);
      return;
    }
    const { data: profile, error: profileError } = await supabase.from("users").select("full_name, email, role").eq("id", data.user.id).maybeSingle();
    if (profileError) {
      await supabase.auth.signOut();
      showNotification("Unable to verify your account profile.");
      setAuthLoading(false);
      return;
    }
    const role = String(profile?.role || data.user.user_metadata?.role || "buyer").toLowerCase();
    if (role === "admin") {
      setAuthOpen(false);
      setAuthForm({ firstName: "", lastName: "", email: "", password: "" });
      setAuthLoading(false);
      router.push("/admin");
      return;
    }
    if (role !== "buyer" && role !== "farmer") {
      await supabase.auth.signOut();
      setAccount(null);
      showNotification("Invalid role for this website.");
      setAuthLoading(false);
      return;
    }
    setAccount({
      id: data.user.id,
      name: profile?.full_name || data.user.user_metadata?.full_name || (role === "farmer" ? "Farmer" : "Buyer"),
      email: profile?.email || data.user.email || cleanEmail,
      role: role as UserRole,
    });
    if (role === "farmer") {
      setFarmerToolsOpen(true);
      setCart([]);
      localStorage.removeItem("letusplant-cart");
      setCurrentView("shop");
      showNotification("Welcome back, Farmer. Farmer Tools enabled.");
    } else {
      showNotification("Welcome back!");
    }
    setAuthOpen(false);
    setAuthForm({ firstName: "", lastName: "", email: "", password: "" });
    setAuthLoading(false);
  }

  function handleProductImageChange(
  event: React.ChangeEvent<HTMLInputElement>
) {
  const file = event.target.files?.[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showNotification("Please select a valid image file.");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showNotification("Image must be smaller than 5MB.");
    return;
  }

  setSelectedProductImage(file);
}


async function handleRestockProduct(product: FarmerProduct) {
  if (!account || account.role !== "farmer") return;

  const input = window.prompt(
    `How many additional units of ${product.name || "this crop"} would you like to add?`
  );

  if (input === null) return;

  const additionalStock = Number(input.trim());

  if (!Number.isSafeInteger(additionalStock) || additionalStock <= 0) {
    showNotification("Please enter a valid positive whole number.");
    return;
  }

  const currentStock = Math.max(0, Number(product.stock) || 0);
  const newStock = currentStock + additionalStock;

  if (!Number.isSafeInteger(newStock)) {
    showNotification("The resulting stock quantity is too large.");
    return;
  }

  setRestockingProductId(String(product.id));

  try {
    const { data, error } = await supabase.rpc("restock_farmer_product", {
      p_product_id: product.id, p_quantity: additionalStock,
    });

    if (error) throw new Error(error.message);


    await Promise.all([
      loadFarmerToolsData(account.id),
      loadProducts(),
    ]);

    showNotification(
      `${product.name} restocked successfully! New stock: ${data}`
    );
  } catch (error) {
    showNotification(
      error instanceof Error ? error.message : "Failed to restock product."
    );
  } finally {
    setRestockingProductId(null);
  }
}

function startProductEdit(product: FarmerProduct) {
  setEditingProductId(String(product.id));
  setEditingProductStock(Number(product.stock ?? 0));
  setSellForm({ name: product.name || "", category: product.category || "Fresh Lettuce",
    price: String(product.price ?? ""), stock: String(product.stock ?? 0),
    description: product.description || product.freshness_info || "",
    imageUrl: product.image_url || product.image || "", location: product.location || "" });
  setSelectedProductImage(null);
  setFarmerTab("sell");
}

async function deleteProduct(product: FarmerProduct) {
  if (!account || !window.confirm(`Delete "${product.name || "this product"}"? Products without order history will be permanently deleted. Products with order history will be archived.`)) return;
  setDeletingProductId(String(product.id));
  try {
    const { data, error } = await supabase.rpc("delete_farmer_product", { p_product_id: product.id });
    if (error) throw error;
    if (!data || !["deleted", "archived"].includes(data.action)) {
      throw new Error("Supabase did not confirm whether the product was deleted or archived.");
    }
    const imageCleanupFailed = data.action === "deleted" && data.image_cleanup_safe
      ? await cleanupDeletedProductImages(product, account.id)
      : false;
    await Promise.all([loadFarmerToolsData(account.id), loadProducts()]);
    showNotification(data.action === "deleted"
      ? imageCleanupFailed
        ? "Product deleted, but its photo could not be removed from storage."
        : "Product deleted successfully."
      : "Product archived because it has order history or related records. Existing order history was preserved.");
  } catch (error) {
    showNotification(error instanceof Error ? error.message : "Could not delete product.");
  } finally { setDeletingProductId(null); }
}

async function cleanupDeletedProductImages(product: FarmerProduct, farmerId: string): Promise<boolean> {
  let cleanupFailed = false;
  const imageUrls = Array.from(new Set([product.image_url, product.image].filter((url): url is string => Boolean(url))));
  for (const imageUrl of imageUrls) {
    try {
      const parsed = new URL(imageUrl);
      const marker = "/storage/v1/object/public/products/";
      const markerIndex = parsed.pathname.indexOf(marker);
      if (markerIndex < 0) continue;
      const objectPath = decodeURIComponent(parsed.pathname.slice(markerIndex + marker.length));
      if (!objectPath.startsWith(`${farmerId}/`)) continue;
      const ownProjectUrl = new URL(supabase.storage.from("products").getPublicUrl(objectPath).data.publicUrl);
      if (ownProjectUrl.origin !== parsed.origin) continue;
      const [imageUrlRefs, imageRefs] = await Promise.all([
        supabase.from("products").select("id").eq("image_url", imageUrl).limit(1),
        supabase.from("products").select("id").eq("image", imageUrl).limit(1),
      ]);
      if (imageUrlRefs.error) throw imageUrlRefs.error;
      if (imageRefs.error) throw imageRefs.error;
      if ((imageUrlRefs.data?.length || 0) > 0 || (imageRefs.data?.length || 0) > 0) continue;
      const { error } = await supabase.storage.from("products").remove([objectPath]);
      if (error) {
        cleanupFailed = true;
        console.warn("Could not remove unreferenced product image:", error.message);
      }
    } catch (error) {
      cleanupFailed = true;
      console.warn("Could not clean up deleted product image:", error);
    }
  }
  return cleanupFailed;
}


  async function handlePublishProduct(
  e: React.FormEvent
) {
  e.preventDefault();

  if (!account || account.role !== "farmer") {
    showNotification(
      "Only farmer accounts can sell products."
    );
    return;
  }

  const name = sellForm.name.trim();
  const categoryValue =
    sellForm.category.trim() || "Fresh Lettuce";

  const price = Number(sellForm.price);
  const stock = Number(sellForm.stock);

  const description = sellForm.description.trim();

  if (!description) {
    showNotification("Product description is required.");
    return;
  }

  if (!name) {
    showNotification("Product name is required.");
    return;
  }

  if (!Number.isFinite(price) || price <= 0) {
    showNotification("Valid price is required.");
    return;
  }

  if (!Number.isSafeInteger(stock) || stock < 0 || (!editingProductId && stock === 0)) {
    showNotification("Stock must be a whole number; new listings require stock above zero.");
    return;
  }

  if (!editingProductId && !selectedProductImage) {
    showNotification("Please select a product image.");
    return;
  }

  setSavingProduct(true);

  try {
    let publicUrl = sellForm.imageUrl || "";
    if (selectedProductImage) {
      const fileExtension = selectedProductImage.name.split(".").pop() || "jpg";
      const fileName = `${account.id}/${Date.now()}.${fileExtension}`;
      const { error: uploadError } = await supabase.storage.from("products").upload(fileName, selectedProductImage, { cacheControl: "3600", upsert: false });
      if (uploadError) throw new Error(uploadError.message);
      publicUrl = supabase.storage.from("products").getPublicUrl(fileName).data.publicUrl;
    }

    const payload = {
      name,
      category: categoryValue,
      price,
      stock,
      farmer_id: account.id,
      farmer: account.name,
      farmer_name: account.name,
      
      description,
      freshness_info: description,
      image: publicUrl || null,
      image_url: publicUrl || null,
      location: sellForm.location.trim() || null,
      status: stock > 0 ? "Available" : "Out of Stock",
      updated_at: new Date().toISOString(),
    };

    if (editingProductId) {
      const { stock: newStock, ...details } = payload;
      const { data, error } = await supabase.from("products").update({ ...details, stock: newStock,
        status: newStock > 0 ? "Available" : "Out of Stock" })
        .eq("id", editingProductId).eq("farmer_id", account.id).is("archived_at", null)
        .select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Listing not found or no longer available to edit.");
    } else {
      const { error } = await supabase.from("products").insert([payload]);
      if (error) throw new Error(error.message);
    }

    setSellForm({
      name: "",
      category: "Fresh Lettuce",
      price: "",
      stock: "",
      description: "",
      imageUrl: "",
      location: "",
    });

    setSelectedProductImage(null);
    setEditingProductId(null);
    setEditingProductStock(null);

    await Promise.all([
      loadProducts(),
      loadFarmerToolsData(account.id),
    ]);

    setFarmerTab("listings");

    showNotification(editingProductId ? "Product updated successfully." : "Product published successfully.");
  } catch (error) {
    showNotification(
      error instanceof Error
        ? error.message
        : "Failed to publish product."
    );
  } finally {
    setSavingProduct(false);
  }
}

  function handleDeliveryMethodChange(method: "Delivery" | "Pickup") {
    setCheckoutForm((previous) => ({
      ...previous,
      deliveryMethod: method,
      paymentMethod: previous.paymentMethod === "GCash" ? "GCash" : method === "Delivery" ? "Cash on Delivery" : "Cash on Pickup",
    }));
  }

  async function handleCheckout() {
    if (account?.role === "farmer") {
      showNotification("Farmer accounts cannot place marketplace orders.");
      setCurrentView("shop");
      return;
    }
    if (!account) {
      showNotification("You must be logged in to place an order.");
      setAuthMode("login");
      setAuthOpen(true);
      return;
    }
    if (cart.length === 0) {
      showNotification("Your cart is empty");
      return;
    }
    if (checkoutForm.paymentMethod === "GCash" && checkoutGcashAvailable !== true) {
      showNotification("GCash is unavailable until this farmer saves a valid GCash number and QR code.");
      return;
    }
    const checkoutFarmerIds = new Set(cart.map((item) => item.farmerId).filter(Boolean));
    if (checkoutFarmerIds.size > 1) {
      showNotification("Please checkout products from one farmer at a time.");
      return;
    }
    if (!checkoutForm.fullName || !checkoutForm.phone || !checkoutForm.email) {
      showNotification("Please fill in your contact details.");
      return;
    }
    if (checkoutForm.deliveryMethod === "Delivery" && (!checkoutForm.address || !checkoutForm.city || !checkoutForm.postalCode)) {
      showNotification("Please provide your full delivery address.");
      return;
    }

    setLoadingOrder(true);
    const payload = {
      ...checkoutForm,
      items: cart.map((item) => ({
        productId: item.id, productName: item.name, price: item.price, quantity: item.quantity,
      })),
    };

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        showNotification("Your session expired. Please log in again.");
        setLoadingOrder(false);
        return;
      }
      const res = await fetch("/api?type=create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setCart([]);
        await Promise.all([loadOrders(), loadProducts()]);
        if (checkoutForm.paymentMethod === "GCash" && json.data?.id) {
          showNotification("Order placed. Pay the farmer directly with GCash.");
        } else {
          showNotification("Order placed successfully.");
        }
        setCurrentView("orders");
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (checkoutForm.paymentMethod === "GCash" && json.data?.id) {
          await openGcashPayment({ id: String(json.data.id) });
        }
      } else {
        const rawMessage = String(json.message || "");
        const isOutOfStock = rawMessage.toLowerCase().includes("no longer available");
        if (isOutOfStock) {
          await loadProducts();
        }
        showNotification(
          isOutOfStock ? "No stock available." : (rawMessage || "Checkout failed. Check database."),
          "error"
        );
      }
    } catch {
      showNotification("An error occurred during checkout", "error");
    }
    setLoadingOrder(false);
  }

  // ==================== RENDER FUNCTIONS ====================
 const renderFarmerTools = () => {
  if (!isFarmer) return null;

  if (!farmerToolsOpen) {
    return (
      <div className="mx-auto mb-8 max-w-7xl px-4 sm:px-6 lg:px-8">
        <button
          onClick={() => setFarmerToolsOpen(true)}
          className="flex w-full items-center justify-between gap-4 rounded-[28px] border border-green-200 bg-white px-6 py-4 text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-xl"
        >
          <div>
            <p className="text-xs font-black uppercase tracking-[3px] text-[#2F6B3B]">
              Farmer Account
            </p>

            <h3 className="mt-1 text-xl font-black text-[#1E2A1F]">
              Open Farmer Tools
            </h3>

            <p className="mt-1 text-sm text-[#5C6B5D]">
              Sell products, monitor health logs, and manage buyer orders.
            </p>
          </div>

          <div className="shrink-0 rounded-full bg-[#2F6B3B] px-5 py-2 text-sm font-black text-white">
            Open
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto mb-10 max-w-7xl px-4 sm:px-6 lg:px-8">
      <section className="overflow-hidden rounded-[36px] border border-green-200 bg-white shadow-xl shadow-green-900/10">
        <div className="border-b border-green-100 bg-gradient-to-br from-[#EFFAF1] to-white p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[3px] text-[#2F6B3B]">
                Farmer Tools
              </p>

              <h2 className="mt-2 text-3xl font-black tracking-tight text-[#1E2A1F]">
                Sell crops and monitor your farm
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5C6B5D]">
                This panel is visible only to farmer accounts.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => {
                  loadFarmerToolsData();
                  void loadFarmerWeather();
                }}
                disabled={farmerLoading || weatherLoading}
                className="rounded-full border border-green-200 bg-white px-5 py-2.5 text-sm font-black text-[#2F6B3B] transition hover:bg-green-50 disabled:opacity-60"
              >
                {farmerLoading || weatherLoading
                  ? "Refreshing..."
                  : "Refresh"}
              </button>

              <button
                onClick={() => setFarmerToolsOpen(false)}
                className="rounded-full bg-[#1E2A1F] px-5 py-2.5 text-sm font-black text-white transition hover:bg-[#2F6B3B]"
              >
                Minimize
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <FarmerStat
              label="My Listings"
              value={farmerProducts.length}
            />

            <FarmerStat
              label="Health Logs"
              value={healthLogs.length}
            />

            <FarmerStat
              label="Buyer Orders"
              value={farmerOrders.length}
            />

            <FarmerStat
              label="Pending Orders"
              value={farmerPendingOrders}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-green-100 p-4">
          {[
            { id: "sell", label: "Sell Product" },
            { id: "listings", label: "Manage Listings" },
            {
              id: "health",
              label: "Health Logs / Monitoring",
            },
            { id: "orders", label: "Farmer Orders" },
            { id: "payment", label: "GCash Details" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() =>
                setFarmerTab(tab.id as FarmerToolTab)
              }
              className={`rounded-full px-5 py-2.5 text-sm font-black transition ${
                farmerTab === tab.id
                  ? "bg-[#2F6B3B] text-white shadow-lg shadow-green-900/20"
                  : "bg-[#F7FBF6] text-[#5C6B5D] hover:bg-green-100 hover:text-[#2F6B3B]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {farmerTab === "sell" &&
            renderFarmerSellForm()}

          {farmerTab === "listings" &&
            renderFarmerListings()}

          {farmerTab === "health" &&
            renderFarmerHealth()}

          {farmerTab === "orders" &&
            renderFarmerOrders()}
          {farmerTab === "payment" && (
            <section className="mx-auto max-w-2xl rounded-[28px] border border-green-100 bg-[#F7FBF6] p-6">
              <h3 className="text-2xl font-black text-[#1E2A1F]">Your GCash details</h3>
              <p className="mt-2 text-sm leading-6 text-[#5C6B5D]">Buyers use these to pay you directly for your orders.</p>
              <label className="mt-5 block text-sm font-bold" htmlFor="farmer-gcash-number">GCash number</label>
              <input id="farmer-gcash-number" value={farmerGcashNumber} onChange={(event) => setFarmerGcashNumber(event.target.value)} placeholder="09XXXXXXXXX" inputMode="tel" className="mt-2 w-full rounded-2xl border border-green-200 bg-white px-5 py-4" />
              <label className="mt-5 block text-sm font-bold" htmlFor="farmer-gcash-qr">GCash QR image (max 300 KB)</label>
              <input id="farmer-gcash-qr" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => handleGcashQrFile(event.target.files?.[0] || null)} className="mt-2 block w-full rounded-2xl border border-green-200 bg-white p-3" />
              {farmerGcashQr && <img src={farmerGcashQr} alt="GCash QR preview" className="mt-4 h-48 w-48 rounded-xl border bg-white object-contain p-2" />}
              <button type="button" onClick={() => void saveFarmerGcash()} disabled={savingGcash} className="mt-5 rounded-full bg-[#2F6B3B] px-6 py-3 font-black text-white disabled:opacity-60">{savingGcash ? "Saving..." : "Save GCash Details"}</button>
            </section>
          )}
        </div>
      </section>
    </div>
  );
};


const renderFarmerSellForm = () => {
  const previewImage = selectedProductImage
    ? URL.createObjectURL(selectedProductImage)
    : "";

       return (
    <div className="space-y-8">
      <form
        onSubmit={handlePublishProduct}
        className="rounded-[28px] border border-green-100 bg-[#F7FBF6] p-6"
      >
        <h3 className="text-2xl font-black text-[#1E2A1F]">
          {editingProductId ? "Edit Product" : "Sell Product"}
        </h3>

        <p className="mt-2 text-sm text-[#5C6B5D]">
          {editingProductId ? "Update this marketplace listing." : "Publish a product to the marketplace."}
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Product Name
            </label>

            <input
              value={sellForm.name}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  name: e.target.value,
                })
              }
              placeholder="Example: Fresh Romaine Lettuce"
              className="w-full rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Category
            </label>

            <select
              value={sellForm.category}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  category: e.target.value,
                })
              }
              className="w-full rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            >
              <option>Fresh Lettuce</option>
              <option>Seeds</option>
              <option>Bundles</option>
              {!['Fresh Lettuce', 'Seeds', 'Bundles'].includes(sellForm.category) && <option>{sellForm.category}</option>}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Location
            </label>

            <input
              value={sellForm.location}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  location: e.target.value,
                })
              }
              placeholder="Example: Busay, Cebu"
              className="w-full rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Price
            </label>

            <input
              type="number"
              min="0.01"
              step="0.01"
              value={sellForm.price}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  price: e.target.value,
                })
              }
              placeholder="₱"
              className="w-full rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Stock
            </label>

            <input
              type="number"
              min={editingProductId ? 0 : 1}
              step="1"
              value={sellForm.stock}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  stock: e.target.value,
                })
              }
              placeholder="Quantity"
              className="w-full rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-2 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Product Picture
            </label>

            <label className="flex cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-green-200 bg-white px-6 py-8 text-center transition hover:border-[#2F6B3B] hover:bg-green-50">
              <div>
                <p className="text-base font-black text-[#1E2A1F]">
                  {editingProductId ? "Replace Product Picture" : "Choose Product Picture"}
                </p>

                <p className="mt-1 text-xs text-[#5C6B5D]">
                  JPG, PNG or WEBP • Maximum 5MB
                </p>

                {selectedProductImage && (
                  <p className="mt-3 text-sm font-black text-[#2F6B3B]">
                    {selectedProductImage.name}
                  </p>
                )}
              </div>

              <input
                type="file"
                accept="image/*"
                onChange={handleProductImageChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-black uppercase tracking-wider text-[#5C6B5D]">
              Description
            </label>

            <textarea
              value={sellForm.description}
              onChange={(e) =>
                setSellForm({
                  ...sellForm,
                  description: e.target.value,
                })
              }
              placeholder="Describe freshness..."
              rows={4}
              className="w-full resize-none rounded-2xl border border-green-100 bg-white px-5 py-3.5 text-sm font-bold outline-none focus:border-[#2F6B3B]"
            />
          </div>
        </div>

        {editingProductId && sellForm.imageUrl && <button type="button" onClick={() => setSellForm({ ...sellForm, imageUrl: "" })} className="mt-2 text-sm font-bold text-red-700">Remove current photo</button>}
        <button
          type="submit"
          disabled={savingProduct}
          className="mt-6 w-full rounded-full bg-[#2F6B3B] px-8 py-4 text-sm font-black text-white shadow-lg shadow-green-900/20 transition hover:-translate-y-1 hover:bg-[#1E2A1F] disabled:opacity-60"
        >
          {savingProduct
            ? "Uploading & Publishing..."
            : editingProductId ? "Save Product Changes" : "Publish Product"}
        </button>
      </form>

      <div className="rounded-[28px] border border-green-100 bg-white p-6">
        <h3 className="text-2xl font-black text-[#1E2A1F]">
          Product Preview
        </h3>

        <div className="mt-6 overflow-hidden rounded-[28px] border border-green-100 bg-white shadow-sm">
          {previewImage ? (
            <div
              className="h-56 bg-cover bg-center"
              style={{
                backgroundImage: `url(${previewImage})`,
              }}
            />
          ) : (
            <div className="flex h-56 items-center justify-center bg-gray-100 text-sm font-medium text-gray-400">
              No image selected
            </div>
          )}

          <div className="p-5">
            <p className="text-xs font-black uppercase tracking-wider text-[#2F6B3B]">
              {sellForm.category}
            </p>

            <h4 className="mt-1 text-xl font-black text-[#1E2A1F]">
              {sellForm.name ? sellForm.name : <span className="italic text-gray-400">Untitled Product</span>}
            </h4>

            <p className="mt-2 text-sm text-[#5C6B5D]">
              Farmer: {account?.name || "Farmer"}
            </p>

            {sellForm.location?.trim() ? (
              <p className="mt-3 text-sm text-gray-600">
                📍 {sellForm.location.trim()}
              </p>
            ) : null}

            {sellForm.price ? (
              <p className="mt-4 text-3xl font-black text-[#2F6B3B]">
                ₱{sellForm.price}
              </p>
            ) : (
              <p className="mt-4 text-sm italic text-gray-400">
                Price not set
              </p>
            )}

            {sellForm.stock ? (
              <p className="mt-2 text-sm font-bold text-[#5C6B5D]">
                Stock: {sellForm.stock}
              </p>
            ) : (
              <p className="mt-2 text-sm italic text-gray-400">
                Stock not set
              </p>
            )}

            <p className="mt-4 line-clamp-4 text-sm leading-6 text-[#5C6B5D]">
              {sellForm.description || <span className="italic text-gray-400">No description entered yet.</span>}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
  const renderFarmerListings = () => (
    <div>
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-2xl font-black text-[#1E2A1F]">Manage My Listings</h3>
          <p className="mt-1 text-sm text-[#5C6B5D]">Products owned by your farmer account.</p>
        </div>
        <button onClick={() => setFarmerTab("sell")} className="rounded-full bg-[#2F6B3B] px-5 py-2.5 text-sm font-black text-white">Add Product</button>
      </div>

      <div className="max-h-[min(70vh,760px)] min-h-48 overflow-y-auto overscroll-contain rounded-[24px] border border-green-100">
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[920px] table-fixed">
            <thead className="bg-[#F7FBF6] text-xs uppercase tracking-[2px] text-[#5C6B5D]">
              <tr>
                <th className="w-[30%] px-5 py-4 text-left">Product</th>
                <th className="w-[13%] px-4 py-4 text-left">Category</th>
                <th className="w-[12%] px-4 py-4 text-left">Price</th>
                <th className="w-[9%] px-4 py-4 text-left">Stock</th>
                <th className="w-[14%] px-4 py-4 text-left">Status</th>
                <th className="w-[22%] px-4 py-4 text-left">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-green-100 bg-white">
              {farmerProducts.length === 0 ? (
                <tr><td colSpan={6} className="px-6 py-14 text-center text-sm font-bold text-[#5C6B5D]">No products listed yet.</td></tr>
              ) : (
                farmerProducts.map((product) => (
                  <tr key={product.id} className="align-middle transition-colors hover:bg-green-50/60">
                    <td className="px-5 py-4">
                      <div className="flex min-w-0 items-center gap-3">
                        {product.image_url || product.image ? (
                          <div className="h-14 w-14 shrink-0 rounded-2xl bg-cover bg-center" style={{ backgroundImage: `url(${product.image_url || product.image})` }} />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-[10px] text-gray-400">
                            No Img
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="break-words text-sm font-black leading-5 text-[#1E2A1F]">{product.name || "Unnamed Product"}</p>
                          <p className="mt-1 text-xs text-[#5C6B5D]">{formatDate(product.created_at)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-normal break-words px-4 py-4 text-sm font-bold leading-5 text-[#5C6B5D]">{product.category || "N/A"}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-sm font-black tabular-nums text-[#2F6B3B]">₱{formatMoney(product.price)}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-sm font-bold tabular-nums text-[#1E2A1F]">{product.stock || 0}</td>
                    <td className="whitespace-nowrap px-4 py-4"><StatusPill text={product.archived_at ? "Unlisted" : Number(product.stock || 0) <= 0 ? "Out of Stock" : "Available"} /></td>
                    <td className="px-3 py-4">
                      <div className="grid grid-cols-3 gap-1.5">
                        <button type="button" disabled={Boolean(product.archived_at)} onClick={() => startProductEdit(product)} className="whitespace-nowrap rounded-lg bg-green-50 px-2 py-2.5 text-[11px] font-black text-green-800 disabled:cursor-not-allowed disabled:opacity-50">Edit</button>
                        <button type="button" disabled={Boolean(product.archived_at) || restockingProductId === String(product.id)} onClick={() => handleRestockProduct(product)} className="whitespace-nowrap rounded-lg bg-blue-50 px-1.5 py-2.5 text-[11px] font-black text-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Restock</button>
                        <button type="button" disabled={deletingProductId === String(product.id)} onClick={() => deleteProduct(product)} className="whitespace-nowrap rounded-lg bg-red-50 px-1.5 py-2.5 text-[11px] font-black text-red-800 disabled:cursor-not-allowed disabled:opacity-50">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 bg-[#F7FBF6] p-3 lg:hidden">
          {farmerProducts.length === 0 ? (
            <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm font-bold text-[#5C6B5D]">No products listed yet.</p>
          ) : farmerProducts.map((product) => {
            const archived = Boolean(product.archived_at);
            const stock = Number(product.stock || 0);
            const status = archived ? "Unlisted" : stock <= 0 ? "Out of Stock" : "Available";
            return (
              <article key={`mobile-${product.id}`} className="rounded-2xl border border-green-100 bg-white p-4 shadow-sm">
                <div className="flex min-w-0 gap-3">
                  {product.image_url || product.image ? (
                    <div className="h-16 w-16 shrink-0 rounded-xl bg-cover bg-center" style={{ backgroundImage: `url(${product.image_url || product.image})` }} />
                  ) : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-green-50 text-xs text-[#5C6B5D]">No image</div>}
                  <div className="min-w-0 flex-1">
                    <h4 className="break-words text-base font-black leading-5 text-[#1E2A1F]">{product.name || "Unnamed Product"}</h4>
                    <p className="mt-1 break-words text-xs font-semibold text-[#5C6B5D]">{product.category || "N/A"}</p>
                    <p className="mt-1 whitespace-nowrap text-sm font-black tabular-nums text-[#2F6B3B]">₱{formatMoney(product.price)}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-green-50 pt-3 text-sm">
                  <span className="font-bold tabular-nums text-[#1E2A1F]">Stock: {stock}</span>
                  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-black ${archived || stock <= 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}>{status}</span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button type="button" disabled={archived} onClick={() => startProductEdit(product)} className="min-h-11 whitespace-nowrap rounded-xl bg-green-50 px-2 text-xs font-black text-green-800 disabled:cursor-not-allowed disabled:opacity-50">Edit</button>
                  <button type="button" disabled={archived || restockingProductId === String(product.id)} onClick={() => handleRestockProduct(product)} className="min-h-11 whitespace-nowrap rounded-xl bg-blue-50 px-2 text-xs font-black text-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Restock</button>
                  <button type="button" disabled={deletingProductId === String(product.id)} onClick={() => deleteProduct(product)} className="min-h-11 whitespace-nowrap rounded-xl bg-red-50 px-2 text-xs font-black text-red-800 disabled:cursor-not-allowed disabled:opacity-50">Delete</button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );

  const renderFarmerHealth = () => (
    <div className="space-y-6">
      <section className="rounded-[28px] border border-green-100 bg-white p-6 shadow-sm">
        <div>
          <p className="text-xs font-black uppercase tracking-[3px] text-[#2F6B3B]">GreenGuard AI</p>
          <h3 className="mt-2 text-2xl font-black text-[#1E2A1F]">Scan a lettuce leaf</h3>
          <p className="mt-2 text-sm leading-6 text-[#5C6B5D]">Choose a clear photo to check for Healthy, Downy Mildew, Powdery Mildew, or Septoria Blight. Saved results appear in your health logs.</p>
        </div>
        <input
          ref={scanInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0] || null;
            setScanImage(file);
            setScanPreview(file ? URL.createObjectURL(file) : "");
            setScanResult("");
          }}
        />
        {scanPreview && <img src={scanPreview} alt="Selected lettuce for scanning" className="mt-5 max-h-80 w-full rounded-2xl object-contain bg-[#F7FBF6]" />}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => scanInputRef.current?.click()} className="rounded-full border border-green-200 px-6 py-3 text-sm font-black text-[#2F6B3B] hover:bg-green-50">{scanImage ? "Choose another photo" : "Choose / Take Photo"}</button>
          <button type="button" onClick={handleFarmerScan} disabled={!scanImage || scanLoading} className="rounded-full bg-[#2F6B3B] px-6 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{scanLoading ? "Scanning…" : "Scan and Save Result"}</button>
        </div>
        {scanResult && <p role="status" className="mt-4 rounded-2xl bg-[#F7FBF6] p-4 text-sm font-bold text-[#2F6B3B]">{scanResult}</p>}
      </section>
      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-[28px] border border-green-100 bg-[#F7FBF6] p-6">
          <h3 className="text-2xl font-black text-[#1E2A1F]">Health Logs / Monitoring</h3>
          <p className="mt-2 text-sm leading-6 text-[#5C6B5D]">View your scan records and live weather conditions.</p>

          <div className="mt-6 grid gap-4">
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <p className="text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">Latest Result</p>
              <p className="mt-1 text-2xl font-black text-[#1E2A1F]">{latestHealthLog ? getDiseaseName(latestHealthLog) : "No scan yet"}</p>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <p className="text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">Confidence</p>
              <p className="mt-1 text-2xl font-black text-[#2F6B3B]">{latestHealthLog ? getConfidence(latestHealthLog) : "N/A"}</p>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-sm">
  <p className="text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">
    Live Temperature
  </p>
  <p className="mt-1 text-2xl font-black text-[#1E2A1F]">
    {weather ? `${weather.temperature.toFixed(1)}°C` : weatherLoading ? "Loading..." : "N/A"}
  </p>
</div>

<div className="rounded-2xl bg-white p-5 shadow-sm">
  <p className="text-xs font-black uppercase tracking-[2px] text-[#5C6B3B]">
    Current Weather
  </p>
  <p className="mt-1 text-lg font-black text-[#2F6B3B]">
    {weather ? weather.description : weatherLoading ? "Loading..." : "N/A"}
  </p>
</div>
          </div>

          <button onClick={() => router.push("/health-logs")} className="mt-6 w-full rounded-full bg-[#2F6B3B] px-8 py-4 text-sm font-black text-white shadow-lg shadow-green-900/20 transition hover:-translate-y-1 hover:bg-[#1E2A1F]">Open Full Health Logs Page</button>
        </div>

        <div className="rounded-[28px] border border-green-100 bg-white p-6">
          <h3 className="text-2xl font-black text-[#1E2A1F]">Recent Scan Records</h3>
          <div className="mt-5 grid gap-4">
            {healthLogs.length === 0 ? (
              <div className="flex min-h-[220px] items-center justify-center rounded-3xl border border-dashed border-green-200 bg-[#F7FBF6] text-sm font-bold text-[#5C6B5D]">No health logs yet.</div>
            ) : (
              healthLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="rounded-[22px] border border-green-100 bg-[#F7FBF6] p-4">
                  <div className="flex flex-col gap-4 md:flex-row">
                    {log.image_url ? <img src={log.image_url} alt="Health log" className="h-28 w-full rounded-2xl object-cover md:w-36" /> : <div className="flex h-28 w-full items-center justify-center rounded-2xl bg-white text-xs font-bold text-[#5C6B5D] md:w-36">No Image</div>}
                    <div className="flex-1">
                      <p className="text-lg font-black text-[#1E2A1F]">{getDiseaseName(log)}</p>
                      <p className="mt-1 text-sm text-[#5C6B5D]">Confidence: <span className="font-black text-[#2F6B3B]">{getConfidence(log)}</span></p>
                      
                      <p className="text-sm text-[#5C6B5D]">Date: {formatDate(log.captured_at || log.created_at)}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="rounded-[28px] border border-green-100 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[3px] text-[#2F6B3B]">Live Weather & Weather Advisory</p>
            <h3 className="mt-2 text-2xl font-black text-[#1E2A1F]">{weather?.location || "Current device location"}</h3>
          </div>
          <button onClick={() => void loadFarmerWeather()} disabled={weatherLoading} className="rounded-full border border-green-200 bg-white px-5 py-2.5 text-sm font-black text-[#2F6B3B] transition hover:bg-green-50 disabled:opacity-60">
            {weatherLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {weather ? (
          <>
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3">
              <WeatherMetric label="Temperature" value={`${weather.temperature.toFixed(1)}°C`} />
              <WeatherMetric label="Condition" value={weather.condition} />
              <WeatherMetric label="Humidity" value={`${weather.humidity}%`} />
              <WeatherMetric label="Wind Speed" value={`${weather.windSpeed.toFixed(1)} m/s`} />
              <WeatherMetric label="Rain Chance" value={weather.rainChance === null ? "Not available" : `${weather.rainChance}%`} />
              <WeatherMetric label="Description" value={weather.description} />
              <WeatherMetric label={`Weather time (${weather.timeZone || "provider local time"})`} value={formatWeatherTime(weather.updatedAt)} />
              <WeatherMetric label="Checked on this device" value={new Date(weather.fetchedAt).toLocaleString()} />
            </div>

            <div className="mt-6 border-t border-green-100 pt-6">
              <p className="text-xs font-black uppercase tracking-[3px] text-[#2F6B3B]">Weather Advisory</p>
              <div className="mt-4 grid gap-3">
                {farmerNotices.map((notice) => (
                  <div key={notice.id} className={`rounded-2xl border p-4 ${notice.tone === "warning" ? "border-amber-200 bg-amber-50 text-amber-800" : notice.tone === "success" ? "border-green-200 bg-green-50 text-green-700" : "border-blue-200 bg-blue-50 text-blue-700"}`}>
                    <p className="text-xs font-black uppercase tracking-[2px]">{notice.title}</p>
                    <p className="mt-1 text-sm font-bold leading-6">{notice.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="mt-6 rounded-2xl bg-[#F7FBF6] p-5 text-sm font-bold text-[#5C6B5D]">
            <p>{weatherLoading ? "Finding your location and loading live weather..." : weatherError || "Location unavailable. Allow location access to view local weather."}</p>
            {!weatherLoading && <button onClick={() => void loadFarmerWeather()} className="mt-4 min-h-11 rounded-full bg-[#2F6B3B] px-5 py-2 text-sm font-black text-white">Retry location</button>}
          </div>
        )}
      </div>
    </div>
  );

  const renderFarmerOrders = () => (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-2xl font-black text-[#1E2A1F]">My Buyer Orders</h3>
          <p className="mt-1 text-sm text-[#5C6B5D]">Orders where your farmer account is assigned as seller.</p>
        </div>
        <button
          type="button"
          onClick={() => setCurrentView("shop")}
          className="min-h-12 rounded-full border border-green-200 bg-white px-5 py-3 text-sm font-black text-[#2F6B3B] transition hover:bg-green-50"
        >Back to Store</button>
      </div>

      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <FarmerSummaryCard label="Total Orders" value={String(farmerOrders.length)} />
        <FarmerSummaryCard label="Pending Orders" value={String(farmerPendingOrders)} />
        <FarmerSummaryCard label="Gross Sales" value={`₱${formatMoney(farmerRevenue)}`} />
      </div>

      <div className="grid gap-4">
        {farmerOrders.length === 0 ? (
          <div className="flex min-h-[220px] items-center justify-center rounded-3xl border border-dashed border-green-200 bg-[#F7FBF6] text-sm font-bold text-[#5C6B5D]">No buyer orders yet.</div>
        ) : (
          farmerOrders.map((order) => {
            const expanded = expandedFarmerOrderId === order.id;
            const action = nextFarmerOrderAction(order.status, order.payment_method, order.payment_status);
            const proofUrl = order.proof_image_url || order.delivery_proof_url;
            const status = order.status || "Pending";
            const isSaving = savingFarmerOrderId === order.id;
            return (
              <article key={order.id} className={`overflow-hidden rounded-[26px] border bg-white shadow-sm transition ${expanded ? "border-[#5DBB63] ring-2 ring-green-100" : "border-green-100 hover:border-green-200"}`}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => {
                    setExpandedFarmerOrderId(expanded ? "" : order.id);
                    setSelectedDeliveryProof(null);
                  }}
                  className="w-full p-5 text-left transition hover:bg-[#F7FBF6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2F6B3B]"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">Order {order.order_code || order.id.slice(0, 8).toUpperCase()}</p>
                      <h4 className="mt-1 truncate text-xl font-black text-[#1E2A1F]">{order.shipping_name || order.email || "Customer"}</h4>
                          {((order as any).payment_reference || (order as any).payment_proof_url) && (
                            <div className="mt-3 w-full max-w-sm rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
                              <p className="text-xs font-black text-green-900 uppercase tracking-wide">Payment Verified by Farmer</p>
                              <p className="mt-1 text-sm text-green-800">
                                <strong>GCash Ref:</strong> {(order as any).payment_reference || "No reference typed"}
                              </p>
                              {(order as any).payment_proof_url && (
                                <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 transition-colors">
                                  View Screenshot Proof
                                </a>
                              )}
                            </div>
                          )}
<div className="mt-3 w-full rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
  <p className="text-xs font-black text-green-900 uppercase tracking-wide">Payment Verified by Farmer</p>
  <p className="mt-1 text-sm text-green-800">
    <strong>GCash Ref:</strong> {(order as any).payment_reference || "No reference typed"}
  </p>
  {(order as any).payment_proof_url && (
    <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 transition-colors">
      View Screenshot Proof
    </a>
  )}
</div>
                          <div className="mt-2 w-full rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
                            <p className="text-xs font-black text-green-900 uppercase tracking-wide">Payment Verified by Farmer</p>
                            <p className="mt-1 text-sm text-green-800">
                              <strong>GCash Ref:</strong> {(order as any).payment_reference || "No reference typed"}
                            </p>
                            {(order as any).payment_proof_url && (
                              <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 transition-colors">
                                View Screenshot Proof
                              </a>
                            )}
                          </div>
                      <p className="mt-1 text-sm text-[#5C6B5D]">{formatDate(order.created_at)} · {order.shipping_address || "No address"}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                      <p className="text-2xl font-black text-[#2F6B3B]">₱{formatMoney(order.total_amount)}</p>
                      <StatusPill text={status} />
                      <span className="text-sm font-black text-[#2F6B3B]">{expanded ? "Hide details ↑" : "Open order →"}</span>
                    </div>
                  </div>
                </button>

                {String(order.payment_method || "").trim().toLowerCase() === "gcash" && status.trim().toLowerCase() === "pending" && (
                  <div className="flex flex-col gap-3 border-t border-green-100 bg-blue-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm font-bold text-blue-900">
                      {order.payment_status === "Awaiting Farmer Confirmation"
                        ? "Buyer reports payment: verify the transfer in your GCash account, then confirm receipt."
                        : order.payment_status === "Paid"
                          ? "Payment verified: mark this order as preparing to continue."
                          : "The buyer can pay now using your GCash QR or number. Confirm receipt after verifying the transfer."}
                    </p>
                    {order.payment_status === "Awaiting Farmer Confirmation" && (
                      <button
                        type="button"
                        disabled={paymentActionOrderId === order.id}
                        onClick={() => {
                          const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:9999;';
    modal.innerHTML = `
        <div style="background:white;padding:32px;border-radius:24px;width:100%;max-width:400px;font-family:system-ui,-apple-system,sans-serif;box-shadow:0 25px 50px -12px rgba(0,0,0,0.25);">
            <h3 style="margin:0 0 8px 0;font-size:22px;font-weight:800;color:#1E2A1F;letter-spacing:-0.5px;">Confirm GCash Received</h3>
            <p style="font-size:14px;color:#5C6B5D;margin-bottom:24px;line-height:1.5;">Enter the reference number or upload a screenshot for the buyer to see.</p>
            
            <label style="display:block;font-size:12px;font-weight:800;color:#2F6B3B;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">GCash Reference Number</label>
            <input type="text" id="gcash-ref-input" placeholder="e.g. 1234 5678 9012" style="width:100%;padding:14px;margin-bottom:20px;border:2px solid #E5E7EB;border-radius:12px;box-sizing:border-box;font-size:15px;color:#1E2A1F;outline:none;transition:border-color 0.2s;" onfocus="this.style.borderColor='#2F6B3B'" onblur="this.style.borderColor='#E5E7EB'" />
            
            <label style="display:block;font-size:12px;font-weight:800;color:#2F6B3B;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Screenshot Proof (Optional)</label>
            <input type="file" id="gcash-file-input" accept="image/*" style="width:100%;margin-bottom:28px;font-size:14px;color:#5C6B5D;font-weight:500;" />
            
            <div style="display:flex;justify-content:flex-end;gap:12px;">
                <button type="button" id="gcash-cancel" style="padding:12px 24px;border-radius:12px;border:2px solid #E5E7EB;background:#fff;color:#5C6B5D;cursor:pointer;font-weight:800;font-size:15px;transition:all 0.2s;">Cancel</button>
                <button type="button" id="gcash-confirm" style="padding:12px 24px;border-radius:12px;background:#2F6B3B;color:#fff;border:none;cursor:pointer;font-weight:800;font-size:15px;box-shadow:0 4px 12px rgba(47,107,59,0.3);transition:all 0.2s;">Confirm</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
                          
                          const close = () => modal.remove();
                          
                          document.getElementById("gcash-cancel")!.onclick = close;
                          document.getElementById("gcash-confirm")!.onclick = () => {
                            const refVal = (document.getElementById("gcash-ref-input") as HTMLInputElement).value;
                            const fileVal = (document.getElementById("gcash-file-input") as HTMLInputElement).files?.[0];
                            close();
                            
                            (window as any).__gcashRef = refVal.trim() || null;
                            
                            if (fileVal) {
                              const reader = new FileReader();
                              reader.onload = (e) => {
                                (window as any).__gcashImage = e.target?.result;
                                void updateGcashPayment(order.id, "farmer-confirm-gcash");
                              };
                              reader.readAsDataURL(fileVal);
                            } else {
                              (window as any).__gcashImage = null;
                              void updateGcashPayment(order.id, "farmer-confirm-gcash");
                            }
                          };
                        }}
                        className="min-h-14 shrink-0 rounded-2xl bg-[#2F6B3B] px-7 py-4 text-base font-black text-white shadow-md hover:bg-[#1E2A1F] disabled:cursor-wait disabled:opacity-60"
                      >
                        {paymentActionOrderId === order.id ? "Confirming..." : "Confirm GCash Received"}
                      </button>
                    )}
                  </div>
                )}

                {expanded && (
                  <div className="border-t border-green-100 bg-[#FBFDFB] p-5 sm:p-6">
                    <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr]">
                      <div className="rounded-2xl border border-green-100 bg-white p-4">
                        <p className="text-xs font-black uppercase tracking-[2px] text-[#2F6B3B]">Buyer and delivery details</p>
                        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                          <div><dt className="font-bold text-[#718075]">Buyer</dt><dd className="font-semibold text-[#1E2A1F]">{order.shipping_name || "Customer"}</dd></div>
                          <div><dt className="font-bold text-[#718075]">Phone</dt><dd className="font-semibold text-[#1E2A1F]">{order.shipping_phone || "Not provided"}</dd></div>
                          <div><dt className="font-bold text-[#718075]">Delivery address</dt><dd className="font-semibold text-[#1E2A1F]">{order.shipping_address || "Farm pickup"}</dd></div>
                          <div><dt className="font-bold text-[#718075]">Payment</dt>
                          <dd className="font-semibold text-[#1E2A1F]">
                            {order.payment_status || "Unpaid"}
                          </dd>
                          {((order as any).payment_reference || (order as any).payment_proof_url) && (
                            <div className="mt-3 w-full rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
                              <p className="text-xs font-black text-green-900 uppercase tracking-wide">Payment Verified by Farmer</p>
                              {(order as any).payment_reference && (
                                <p className="mt-1 text-sm text-green-800">
                                  <strong>GCash Ref:</strong> {(order as any).payment_reference}
                                </p>
                              )}
                              {(order as any).payment_proof_url ? (
                                <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 transition-colors">
                                  View Screenshot Proof
                                </a>
                              ) : (
                                <p className="mt-1 text-xs font-semibold text-green-700">No screenshot uploaded</p>
                              )}
                            </div>
                          )}</div>
                        </dl>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <StatusPill text={`Order: ${status}`} />
                          <StatusPill text={`Delivery: ${order.delivery_status || status}`} />
                        </div>
                        <div className="mt-5 border-t border-green-100 pt-4">
                          <p className="text-xs font-black uppercase tracking-[2px] text-[#2F6B3B]">Items in this order</p>
                          <div className="mt-2 divide-y divide-green-50">
                            {(order.order_items || []).length ? order.order_items?.map((item, index) => (
                              <div key={`${order.id}-item-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                                <span className="min-w-0 truncate font-semibold text-[#1E2A1F]">{item.product_name || "Product"} × {item.quantity || 0}</span>
                                <span className="shrink-0 font-black text-[#2F6B3B]">₱{formatMoney(item.subtotal ?? Number(item.price || 0) * Number(item.quantity || 0))}</span>
                              </div>
                            )) : <p className="py-2 text-sm text-[#718075]">No item details are available.</p>}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-green-100 bg-white p-4">
                        <p className="text-xs font-black uppercase tracking-[2px] text-[#2F6B3B]">Current status action</p>
                        <p className="mt-2 text-sm leading-6 text-[#5C6B5D]">
                          {order.payment_method === "GCash" && order.payment_status === "Unpaid"
                            ? "The buyer can pay using your saved GCash QR or number. Verify the transfer before confirming receipt."
                            : order.payment_method === "GCash" && order.payment_status === "Awaiting Farmer Confirmation"
                              ? "The buyer says they paid. Verify the transfer in your GCash account before confirming receipt."
                              : order.payment_method === "GCash" && order.payment_status === "Paid" && status.toLowerCase() === "pending"
                                ? "Payment is confirmed. Mark the order as preparing, then mark it as shipped and submit delivery proof."
                                : order.payment_method === "GCash" && order.payment_status === "Paid"
                                  ? "Payment is confirmed. Continue processing this order."
                                : action
                                  ? `The buyer will see this order move to ${action.next} after you confirm.`
                                  : status.toLowerCase() === "shipped"
                                    ? "Submit a delivery photo to mark this order Delivered and show the proof to the buyer."
                                    : status.toLowerCase() === "delivered"
                                      ? "The buyer can view the delivery proof and confirm receipt from their orders page."
                                      : "This order has no further farmer status action."}
                        </p>
                        {action && !(order.payment_method === "GCash" && order.payment_status !== "Paid") && (
                          <button
                            type="button"
                            disabled={isSaving || Boolean(savingFarmerOrderId)}
                            onClick={() => void updateFarmerOrderStatus(order, action.next)}
                            className="mt-4 w-full rounded-full bg-[#2F6B3B] px-5 py-3 text-sm font-black text-white transition hover:bg-[#1E2A1F] disabled:cursor-wait disabled:opacity-60"
                          >
                            {isSaving ? "Updating…" : action.label}
                          </button>
                        )}
                        {status.toLowerCase() === "shipped" && !proofUrl && (
                          <div className="mt-4 space-y-3">
                            <label className="block text-sm font-bold text-[#1E2A1F]" htmlFor={`delivery-proof-${order.id}`}>Delivery photo</label>
                            <input
                              id={`delivery-proof-${order.id}`}
                              type="file"
                              accept="image/*"
                              capture="environment"
                              disabled={isSaving || Boolean(savingFarmerOrderId)}
                              onChange={(event) => setSelectedDeliveryProof(event.target.files?.[0] || null)}
                              className="block w-full rounded-xl border border-green-200 bg-[#F7FBF6] p-2 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-green-100 file:px-4 file:py-2 file:font-bold file:text-[#2F6B3B]"
                            />
                            {deliveryProofPreviewUrl && selectedDeliveryProof && (
                              <img src={deliveryProofPreviewUrl} alt="Delivery proof preview" className="max-h-64 w-full rounded-xl border border-green-100 bg-white object-contain" />
                            )}
                            {selectedDeliveryProof && (
                              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-green-50 p-3">
                                <span className="min-w-0 truncate text-sm font-semibold text-[#375C3B]">Ready: {selectedDeliveryProof.name}</span>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void submitFarmerDeliveryProof(order)}
                                  className="rounded-full bg-[#2F6B3B] px-5 py-2.5 text-sm font-black text-white disabled:opacity-60"
                                >
                                  {isSaving ? "Uploading…" : "Submit photo"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        {proofUrl && (
                          <a href={proofUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-full border border-green-200 px-5 py-2.5 text-sm font-black text-[#2F6B3B] hover:bg-green-50">View submitted delivery photo</a>
                        )}
                        <button
                          type="button"
                          onClick={() => router.push(`/messages?orderId=${encodeURIComponent(order.id)}`)}
                          className="mt-3 block w-full rounded-full border border-green-200 bg-white px-5 py-2.5 text-sm font-black text-[#2F6B3B] hover:bg-green-50"
                        >Chat with Buyer</button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );

const renderHome = () => (
  <div className="relative mx-auto grid min-h-[85vh] max-w-7xl items-center gap-16 overflow-hidden px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8">
    {/* Soft background decorations */}
    <div className="pointer-events-none absolute -left-28 top-12 h-72 w-72 rounded-full bg-green-200/35 blur-3xl" />
    <div className="pointer-events-none absolute -right-24 bottom-10 h-80 w-80 rounded-full bg-[#5DBB63]/15 blur-3xl" />

    {/* LEFT CONTENT */}
    <div className="relative z-10 animate-in slide-in-from-left-8 duration-1000 fade-in">
      <div className="inline-flex items-center gap-2 rounded-full border border-green-200 bg-white/75 px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#2F6B3B] shadow-sm backdrop-blur-sm">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#2F6B3B]" />
        </span>

        From Local Farmers
      </div>

      <h1 className="mt-8 text-5xl font-black leading-[1.1] tracking-tight md:text-6xl lg:text-[72px]">
        Fresh lettuce,
        <br />

        <span className="bg-gradient-to-r from-[#2F6B3B] to-[#5DBB63] bg-clip-text text-transparent">
          grown with trust.
        </span>
      </h1>

      <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#5C6B5D]">
        Buy fresh lettuce, quality seeds, and farm bundles directly from
        local farmers on the GreenGuard AI platform.
      </p>

      <div className="mt-10 flex flex-wrap items-center gap-5">
        <button
          onClick={() => setCurrentView("shop")}
          className="group flex items-center gap-2 rounded-full bg-[#2F6B3B] px-8 py-4 text-sm font-bold text-white shadow-[0_8px_20px_rgba(47,107,59,0.3)] ring-4 ring-[#2F6B3B]/10 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_12px_25px_rgba(47,107,59,0.4)] active:scale-95"
        >
          Enter Marketplace

          <svg
            className="h-4 w-4 transition-transform group-hover:translate-x-1"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
              d="M14 5l7 7m0 0l-7 7m7-7H3"
            />
          </svg>
        </button>
      </div>
    </div>

    {/* RIGHT HERO IMAGE */}
    <div className="relative z-10 hidden animate-in slide-in-from-right-8 fade-in delay-150 duration-1000 lg:block">
      <div className="group relative overflow-hidden rounded-[40px] border-[8px] border-white bg-white shadow-2xl shadow-green-900/10 transition-transform duration-700 hover:-translate-y-4">
        <div
          className="h-[650px] w-full bg-cover bg-center transition-transform duration-[2000ms] group-hover:scale-110"
          style={{
            backgroundImage:
              "url('/images/products/letuce1.jpg')",
          }}
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-40 transition-opacity duration-700 group-hover:opacity-60" />

        {/* DECORATIVE CAPTION */}
        <div className="absolute bottom-10 left-10 translate-y-4 rounded-3xl border border-white/20 bg-white/95 p-6 shadow-2xl backdrop-blur-xl transition-all duration-700 group-hover:translate-y-0">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 shadow-inner">
              <svg
                className="h-6 w-6 text-green-600"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#2F6B3B]">
                GreenGuard AI
              </p>

              <p className="text-lg font-black text-gray-900">
                Smart Farming Platform
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);
  const renderShop = () => (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between animate-in slide-in-from-bottom-4 fade-in duration-500">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-[#2F6B3B]">Marketplace</p>
          <h2 className="mt-2 text-4xl font-black tracking-tight md:text-5xl">Shop the harvest</h2>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap gap-4 rounded-[28px] bg-white p-3 shadow-sm ring-1 ring-black/5 animate-in slide-in-from-bottom-6 fade-in duration-500 delay-75">
        <input className="min-w-[250px] flex-1 rounded-xl bg-[#F7FBF6] px-5 py-3.5 text-sm font-medium outline-none transition-all focus:bg-green-50 focus:ring-2 focus:ring-[#2F6B3B]/20" placeholder="Search fresh lettuce..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="cursor-pointer rounded-xl bg-[#F7FBF6] px-5 py-3.5 text-sm font-medium outline-none transition-colors hover:bg-green-50" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option>All Categories</option><option>Fresh Lettuce</option><option>Seeds</option><option>Bundles</option>
        </select>
        <select className="cursor-pointer rounded-xl bg-[#F7FBF6] px-5 py-3.5 text-sm font-medium outline-none transition-colors hover:bg-green-50" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option>Default</option><option>Price: Low to High</option><option>Price: High to Low</option><option>Newest</option>
        </select>
      </div>

      <div className="mt-12 grid gap-8 md:grid-cols-2 xl:grid-cols-3">
        {filteredProducts.map((product, i) => (
          <div key={product.id} className="group flex flex-col rounded-[32px] bg-white p-3 shadow-sm ring-1 ring-black/5 transition-all duration-500 hover:-translate-y-3 hover:shadow-2xl hover:shadow-green-900/10 animate-in slide-in-from-bottom-8 fade-in fill-mode-both" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="relative h-64 w-full overflow-hidden rounded-[24px]">
              <div className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-110" style={{ backgroundImage: `url(${product.image})` }} />
              {Number(product.stock) <= 0 ? (
                <div role="img" aria-label={`${product.name} is out of stock`} className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#14251a]/75 via-[#2F6B3B]/55 to-[#14251a]/75 px-5 backdrop-blur-[2px]">
                  <div className="flex w-full max-w-sm items-center justify-center gap-4 rounded-3xl border border-white/60 bg-white/90 px-5 py-5 text-[#1E2A1F] shadow-2xl backdrop-blur-md">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700">
                      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l2.2 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.4L21 8H7M4 4l16 16" /></svg>
                    </span>
                    <span className="text-left">
                      <span className="block text-[10px] font-black uppercase tracking-[2px] text-[#718075]">Currently</span>
                      <span className="block text-xl font-black uppercase leading-tight tracking-wide text-red-800 sm:text-2xl">Out of Stock</span>
                    </span>
                  </div>
                </div>
              ) : (
                <span className="absolute right-4 top-4 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md">Stock: {product.stock}</span>
              )}
            </div>

            <div className="flex flex-1 flex-col p-5">
              <p className="text-sm font-bold text-[#5C6B5D]">{product.farmer}</p>
              <h3 className="mt-1 text-xl font-black text-gray-900">{product.name}</h3>
              <p className="mt-1 text-xs font-medium uppercase tracking-wider text-gray-500">{product.category}</p>

              <div className="mt-auto flex items-center justify-between pt-6">
                <p className="text-3xl font-black text-[#2F6B3B]">₱{formatMoney(product.price)}</p>
                <div className="flex gap-2">
                  <button onClick={() => setSelectedProduct(product)} className="flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-[#2F6B3B] transition-colors hover:bg-green-100">👁</button>
                  {!isFarmer && (
                    <button onClick={() => addToCart(product)} disabled={Number(product.stock) <= 0} aria-label={Number(product.stock) <= 0 ? `${product.name} is out of stock` : `Add ${product.name} to cart`} title={Number(product.stock) <= 0 ? "Out of stock" : "Add to cart"} className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2F6B3B] text-white shadow-[0_8px_16px_rgba(47,107,59,0.3)] transition-all duration-300 hover:scale-110 active:scale-95 disabled:cursor-not-allowed disabled:bg-gray-400 disabled:opacity-100 disabled:shadow-none disabled:hover:scale-100">
                      {Number(product.stock) <= 0 ? (
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M3 3h2l2.2 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.4L21 8H7M4 4l16 16" /></svg>
                      ) : (
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderCheckout = () => (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-8 animate-in slide-in-from-left-8 fade-in duration-700">
          <div className="rounded-[32px] bg-white p-8 shadow-sm ring-1 ring-black/5">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-2xl font-black tracking-tight text-gray-900">Your Cart</h2>
              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-[#2F6B3B]">{cartCount} Items</span>
            </div>

            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-gray-100 bg-gray-50 py-12 text-center">
                <p className="font-medium text-gray-500">Your cart is completely empty.</p>
                <button onClick={() => setCurrentView("shop")} className="mt-4 rounded-full bg-white px-6 py-2 text-sm font-bold text-[#2F6B3B] shadow-sm ring-1 ring-gray-200 hover:bg-gray-50">Browse Store</button>
              </div>
            ) : (
              <div className="space-y-4">
                {cart.map((item, i) => (
                  <div key={item.id} className="group flex items-center gap-4 rounded-[20px] border border-gray-100 bg-white p-4 transition-all hover:shadow-md animate-in slide-in-from-bottom-4 fade-in fill-mode-both" style={{ animationDelay: `${i * 100}ms` }}>
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-[14px]">
                      <div className="h-full w-full bg-cover bg-center transition-transform duration-500 group-hover:scale-110" style={{ backgroundImage: `url(${item.image})` }} />
                    </div>
                    <div className="flex flex-1 flex-col">
                      <h3 className="text-base font-bold text-gray-900">{item.name}</h3>
                      <p className="text-xs font-medium text-gray-500">{item.farmer}</p>
                      <p className="mt-1 text-lg font-black text-[#2F6B3B]">₱{formatMoney(item.price)}</p>
                    </div>
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-gray-50 p-1 sm:flex-row sm:gap-4 sm:px-2 sm:py-1">
                      <button onClick={() => updateQuantity(item.id, -1)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-white font-bold text-gray-600 shadow-sm ring-1 ring-black/5 transition-all hover:bg-gray-100 hover:text-gray-900 active:scale-95">-</button>
                      <span className="w-4 text-center text-sm font-bold text-gray-900">{item.quantity}</span>
                      <button onClick={() => updateQuantity(item.id, 1)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-white font-bold text-gray-600 shadow-sm ring-1 ring-black/5 transition-all hover:bg-gray-100 hover:text-gray-900 active:scale-95">+</button>
                    </div>
                    <button type="button" onClick={() => updateQuantity(item.id, -item.quantity)} aria-label={`Remove ${item.name} from cart`} className="rounded-full px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50">Remove</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`rounded-[32px] bg-white p-8 shadow-sm ring-1 ring-black/5 transition-opacity ${cart.length === 0 ? "pointer-events-none opacity-50" : "opacity-100"}`}>
            <h3 className="text-lg font-black text-gray-900">Delivery Information</h3>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <input value={checkoutForm.fullName} onChange={(e) => setCheckoutForm({ ...checkoutForm, fullName: e.target.value })} placeholder="Full Name" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300" />
              <input value={checkoutForm.email} onChange={(e) => setCheckoutForm({ ...checkoutForm, email: e.target.value })} placeholder="Email" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300" />
              <input value={checkoutForm.phone} onChange={(e) => setCheckoutForm({ ...checkoutForm, phone: e.target.value })} placeholder="Phone" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300 md:col-span-2" />
            </div>

            <div className="mt-6">
              <p className="mb-3 text-xs font-black uppercase tracking-[2px] text-gray-500">Delivery Method</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["Delivery", "Pickup"] as const).map((method) => (
                  <button key={method} type="button" onClick={() => handleDeliveryMethodChange(method)} className={`rounded-2xl border px-5 py-4 text-left text-sm font-black transition ${checkoutForm.deliveryMethod === method ? "border-[#2F6B3B] bg-green-50 text-[#2F6B3B]" : "border-gray-100 bg-gray-50 text-gray-600"}`}>
                    {method}
                  </button>
                ))}
              </div>
            </div>

            {checkoutForm.deliveryMethod === "Delivery" && (
              <div className="mt-6 grid gap-4">
                <input value={checkoutForm.address} onChange={(e) => setCheckoutForm({ ...checkoutForm, address: e.target.value })} placeholder="Street Address" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <input value={checkoutForm.city} onChange={(e) => setCheckoutForm({ ...checkoutForm, city: e.target.value })} placeholder="City" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300" />
                  <input value={checkoutForm.postalCode} onChange={(e) => setCheckoutForm({ ...checkoutForm, postalCode: e.target.value })} placeholder="Postal Code" className="rounded-2xl border border-gray-100 bg-gray-50 px-5 py-3.5 text-sm font-medium outline-none focus:border-green-300" />
                </div>
              </div>
            )}

            <div className="mt-6">
              <p className="mb-3 text-xs font-black uppercase tracking-[2px] text-gray-500">Payment Method</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {([checkoutForm.deliveryMethod === "Delivery" ? "Cash on Delivery" : "Cash on Pickup", "GCash"] as const).map((method) => (
                  <button key={method} type="button" disabled={method === "GCash" && checkoutGcashAvailable !== true} onClick={() => setCheckoutForm((previous) => ({ ...previous, paymentMethod: method }))} className={`rounded-2xl border px-5 py-4 text-left text-sm font-black disabled:cursor-not-allowed disabled:opacity-55 ${checkoutForm.paymentMethod === method ? "border-[#2F6B3B] bg-green-50 text-[#2F6B3B]" : "border-gray-100 bg-gray-50 text-gray-600"}`}>
                    {method}<span className="mt-1 block text-xs font-medium text-gray-500">{method === "GCash" ? checkoutGcashAvailable === true ? "The farmer accepts your request before you can pay." : checkoutGcashAvailable === false ? "Unavailable: the farmer has not saved a GCash number and QR code." : "Checking whether the farmer has GCash details." : "Pay the farmer when you receive or collect the order."}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="h-fit rounded-[32px] bg-white p-8 shadow-xl shadow-green-900/5 ring-1 ring-black/5">
          <h2 className="text-2xl font-black text-gray-900">Order Summary</h2>
          <div className="mt-6 space-y-4">
            <div className="flex justify-between text-sm text-gray-500"><span>Subtotal</span><span className="font-bold text-gray-900">₱{formatMoney(subtotal)}</span></div>
            <div className="flex justify-between text-sm text-gray-500"><span>Shipping</span><span className="font-bold text-gray-900">₱{formatMoney(shipping)}</span></div>
            <div className="flex justify-between text-sm text-gray-500"><span>Delivery Method</span><span className="font-bold text-gray-900">{checkoutForm.deliveryMethod}</span></div>
            <div className="flex justify-between text-sm text-gray-500"><span>Payment</span><span className="font-bold text-gray-900">{checkoutForm.paymentMethod}</span></div>
            <div className="border-t border-gray-100 pt-4">
              <div className="flex items-end justify-between">
                <span className="font-black text-gray-900">Total</span>
                <span className="text-4xl font-black text-[#2F6B3B]">₱{formatMoney(total)}</span>
              </div>
            </div>
          </div>
          <button onClick={handleCheckout} disabled={loadingOrder || cart.length === 0 || (checkoutForm.paymentMethod === "GCash" && checkoutGcashAvailable !== true)} className="mt-8 w-full rounded-full bg-[#2F6B3B] px-8 py-4 text-sm font-black text-white shadow-lg shadow-green-900/20 transition hover:-translate-y-1 hover:bg-[#1E2A1F] disabled:cursor-not-allowed disabled:opacity-50">
                    {loadingOrder ? "Sending Request..." : checkoutForm.paymentMethod === "GCash" ? "Request Order — Pay After Acceptance" : "Place Order"}
          </button>
        </div>
      </div>
    </div>
  );

  const renderOrders = () => (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div>
        <p className="text-sm font-bold uppercase tracking-widest text-[#2F6B3B]">My Orders</p>
        <h2 className="mt-2 text-4xl font-black tracking-tight md:text-5xl">Order history</h2>
      </div>

      <div className="mt-10 grid gap-6">
        {orders.length === 0 ? (
          <div className="flex min-h-[300px] items-center justify-center rounded-[32px] border-2 border-dashed border-green-100 bg-white text-sm font-bold text-[#5C6B5D]">No orders yet.</div>
        ) : (
          orders.map((order) => (
            <div key={order.id} className="rounded-[32px] border border-green-100 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">Order #{order.orderCode || order.id.slice(0, 8).toUpperCase()}</p>
                  <h3 className="mt-1 text-xl font-black text-[#1E2A1F]">{order.fullName}</h3>
                  <p className="mt-1 text-sm text-[#5C6B5D]">{formatDate(order.date)}</p>
                </div>
                <div className="lg:text-right">
                  <p className="text-3xl font-black text-[#2F6B3B]">₱{formatMoney(order.total_amount)}</p>
                  <div className="mt-2 flex flex-wrap gap-2 lg:justify-end">
                    <StatusPill text={order.status} />
                    <StatusPill text={`Delivery: ${order.deliveryStatus || order.status}`} />
                    <StatusPill text={`Payment: ${order.paymentStatus || "Unpaid"}`} />
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {order.items.map((item) => (
                  <div key={`${order.id}-${item.productId}`} className="rounded-2xl bg-[#F7FBF6] p-4">
                    <p className="font-black text-[#1E2A1F]">{item.productName}</p>
                    <p className="mt-1 text-sm text-[#5C6B5D]">{item.quantity} × ₱{formatMoney(item.price)}</p>
                    <p className="mt-2 font-black text-[#2F6B3B]">₱{formatMoney(item.subtotal)}</p>
                  </div>
                ))}
              </div>
              {order.paymentMethod === "GCash" && order.paymentStatus !== "Paid" && !order.status.toLowerCase().includes("cancel") && (
                <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4">
                  {order.paymentStatus === "Awaiting Farmer Confirmation" ? (
                    <div>
                      <p className="text-sm font-bold leading-6 text-amber-900">Payment reported. The farmer must verify the transfer in GCash before this order can proceed.</p>
                      <button type="button" onClick={() => void openGcashPayment(order)} className="mt-3 rounded-full border border-[#2F6B3B] px-5 py-3 text-sm font-black text-[#2F6B3B]">View payment details</button>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-bold leading-6 text-blue-900">Order placed. Pay the farmer directly using the QR code or GCash number below. Send the exact order total.</p>
                      <button type="button" onClick={() => void openGcashPayment(order)} disabled={gcashDetailsOrderId === order.id && !gcashDetails} className="mt-4 w-full rounded-2xl bg-[#2F6B3B] px-6 py-5 text-lg font-black text-white shadow-md hover:bg-[#1E2A1F] disabled:opacity-60 sm:w-auto">
                        {gcashDetailsOrderId === order.id && !gcashDetails ? "Loading payment details…" : "Pay with GCash"}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {gcashPaymentModalOrderId === order.id && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby={`gcash-payment-title-${order.id}`} onClick={() => setGcashPaymentModalOrderId("")}>
                  <div className="relative max-h-[96vh] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-white p-5 shadow-2xl sm:p-8" onClick={(event) => event.stopPropagation()}>
                    <button type="button" aria-label="Close payment screen" onClick={() => setGcashPaymentModalOrderId("")} className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-2xl font-bold text-gray-700">×</button>
                    <p className="text-sm font-black uppercase tracking-widest text-[#2F6B3B]">Required order payment</p>
                    <h2 id={`gcash-payment-title-${order.id}`} className="mt-2 pr-12 text-3xl font-black text-[#1E2A1F]">Pay with GCash</h2>
                    {gcashDetailsOrderId === order.id && gcashDetails ? (
                      <div className="mt-5 text-center">
                        <p className="text-lg font-bold text-[#1E2A1F]">Pay {gcashDetails.farmerName}</p>
                        <p className="mt-2 text-4xl font-black text-[#2F6B3B]">{PHP_SYMBOL}{formatMoney(gcashDetails.amount)}</p>
                        <p className="mt-1 text-sm font-bold text-[#5C6B5D]">Send this exact amount</p>
                        <img src={gcashDetails.qr} alt={`${gcashDetails.farmerName} GCash QR code`} className="mx-auto mt-5 h-[min(68vw,380px)] w-[min(68vw,380px)] rounded-2xl border border-gray-200 bg-white object-contain p-2" />
                        <div className="mx-auto mt-4 max-w-lg rounded-2xl bg-[#F2F8F1] p-4">
                          <p className="text-sm font-bold text-[#5C6B5D]">Farmer’s GCash number</p>
                          <p className="mt-1 text-3xl font-black tracking-wide text-[#1E2A1F]">{gcashDetails.number}</p>
                        </div>
                        <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-[#5C6B5D]">Scan the QR or send to the number. Complete the transfer in GCash, then tell the farmer to verify it. This website cannot confirm a transfer automatically.</p>
                        {order.paymentStatus === "Awaiting Farmer Confirmation" ? (
                          <p className="mt-5 rounded-xl bg-amber-50 p-4 font-bold text-amber-900">You reported payment. Waiting for the farmer to verify it in GCash.</p>
                        ) : (
                          <button type="button" onClick={() => void updateGcashPayment(order.id, "buyer-mark-gcash-sent")} disabled={paymentActionOrderId === order.id} className="mt-5 w-full rounded-2xl bg-[#1E2A1F] px-6 py-5 text-lg font-black text-white disabled:opacity-60">
                            {paymentActionOrderId === order.id ? "Notifying farmer…" : "I’ve paid — ask farmer to verify"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="mt-8 rounded-2xl bg-gray-50 p-8 text-center text-lg font-bold text-[#5C6B5D]">Loading the farmer’s payment details…</div>
                    )}
                  </div>
                </div>
              )}
              {canCancelUnpaidOrder(order) && (
                <button
                  type="button"
                  onClick={() => void cancelUnpaidOrder(order)}
                  disabled={Boolean(cancellingOrderId)}
                  className="mt-5 rounded-full border border-red-200 bg-white px-5 py-3 text-sm font-black text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                >
                  {cancellingOrderId === order.id ? "Cancelling..." : "Cancel order (before paying or notifying)"}
                </button>
              )}
              {order.proofImageUrl && (
                <a href={order.proofImageUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex rounded-full border border-green-200 bg-green-50 px-5 py-2.5 text-sm font-black text-[#2F6B3B] hover:bg-green-100">View delivery proof photo</a>
              )}
              {(order.status.toLowerCase().includes("delivered") || (order.deliveryStatus || "").toLowerCase().includes("delivered")) && !order.confirmedReceived && (
                <button
                  type="button"
                  disabled={confirmingReceivedOrderId === order.id || Boolean(confirmingReceivedOrderId)}
                  onClick={() => void confirmBuyerOrderReceived(order)}
                  className="mt-5 rounded-full bg-[#2F6B3B] px-5 py-3 text-sm font-black text-white hover:bg-[#1E2A1F] disabled:opacity-60"
                >
                  {confirmingReceivedOrderId === order.id ? "Confirming…" : "Confirm received"}
                </button>
              )}
              <button onClick={() => router.push(`/messages?orderId=${encodeURIComponent(order.id)}`)} className="mt-5 rounded-full bg-[#2F6B3B] px-5 py-3 text-sm font-black text-white hover:bg-[#1E2A1F]">{((order as any).payment_reference || (order as any).payment_proof_url) && (
                        <div className="mt-4 mb-2 rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
                          <div className="flex items-center gap-2 mb-1">
                            <svg className="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                            <p className="text-sm font-bold text-green-800">Payment Verified by Farmer</p>
                          </div>
                          {(order as any).payment_reference && <p className="text-sm text-green-700">GCash Ref: <span className="font-bold">{(order as any).payment_reference}</span></p>}
                          {(order as any).payment_proof_url && (
                            <a href={(order as any).payment_proof_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-bold text-blue-600 underline">
                              View Screenshot Proof
                            </a>
                          )}
                        </div>
                      )}
                      {/* FORCED PROOF UI */}
                      {(order.payment_status === "Paid") && (
                        <div className="mt-4 mb-4 rounded-xl border-2 border-green-500 bg-green-50 p-5">
                          <div className="flex items-center gap-2 mb-2">
                            <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                            <h4 className="text-lg font-black text-green-900">Payment Verified by Farmer</h4>
                          </div>
                          <p className="mb-3 text-sm font-semibold text-green-800">
                            <strong>GCash Ref:</strong> {(order as any).payment_reference || "No reference typed by farmer"}
                          </p>
                          {(order as any).payment_proof_url ? (
                            <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-700">
                              View Screenshot Proof
                            </a>
                          ) : (
                            <p className="text-sm font-bold text-green-700">No screenshot uploaded</p>
                          )}
                        </div>
                      )}
                      {/* FINAL PROOF BOX */}
                      {order.payment_status === "Paid" && (
                        <div className="mt-4 mb-4 rounded-xl border-2 border-green-500 bg-green-50 p-5 shadow-sm">
                          <div className="flex items-center gap-2 mb-2">
                            <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                            <h4 className="text-lg font-black text-green-900">Payment Verified by Farmer</h4>
                          </div>
                          <p className="mb-3 text-sm font-semibold text-green-800">
                            <strong>GCash Ref:</strong> {(order as any).payment_reference || "No reference typed"}
                          </p>
                          {(order as any).payment_proof_url ? (
                            <a href={(order as any).payment_proof_url} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-700">
                              View Screenshot Proof
                            </a>
                          ) : (
                            <p className="text-sm font-bold text-green-700 mb-3">No screenshot uploaded</p>
                          )}
                          
                          {!((order as any).payment_proof_seen) ? (
                            <button onClick={async () => {
                              const { error } = await supabase.from("orders").update({ payment_proof_seen: true }).eq("id", order.id);
                              if (!error) window.location.reload();
                            }} className="mt-4 block w-full rounded-lg bg-[#2F6B3B] py-3 text-center text-sm font-bold text-white hover:bg-[#1E2A1F] transition-colors">
                              Mark as Seen
                            </button>
                          ) : (
                            <p className="mt-4 text-center text-sm font-bold text-green-700 border-t border-green-200 pt-3">? You marked this as seen</p>
                          )}
                        </div>
                      )}
                      Chat with Farmer</button>
            </div>
          ))
        )}
      </div>
    </div>
  );

  const renderAbout = () => (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-[40px] border border-green-100 bg-white shadow-xl shadow-green-900/5 ring-1 ring-black/5">
        <div className="grid lg:grid-cols-[0.8fr_1.2fr]">
          <div className="relative flex min-h-[340px] items-center justify-center overflow-hidden bg-gradient-to-br from-[#EAF7EC] via-white to-[#F7FBF6] p-10">
            <div className="absolute -left-20 -top-20 h-56 w-56 rounded-full bg-[#5DBB63]/20 blur-3xl" />
            <div className="absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-[#2F6B3B]/15 blur-3xl" />
            <div className="relative flex h-56 w-56 items-center justify-center rounded-[42px] border border-white/80 bg-white/80 p-8 shadow-[0_24px_70px_rgba(47,107,59,0.18)] backdrop-blur-xl sm:h-64 sm:w-64">
              <img src="/green.png" alt="GreenGuard AI official logo" className="h-full w-full object-contain" />
            </div>
          </div>

          <div className="p-8 sm:p-10 md:p-14">
            <p className="text-sm font-black uppercase tracking-[3px] text-[#2F6B3B]">About GreenGuard AI</p>
            <h2 className="mt-4 text-4xl font-black tracking-tight text-[#1E2A1F] md:text-6xl">Smart farming meets local commerce.</h2>
            <p className="mt-6 text-lg leading-8 text-[#5C6B5D]">GreenGuard AI is an AI and IoT-integrated smart farming platform designed for lettuce disease detection, farmer monitoring, and a connected local marketplace.</p>
            <p className="mt-4 text-lg leading-8 text-[#5C6B5D]">The current web system supports buyer marketplace access, farmer selling tools, health logs, live weather context, and order management.</p>
            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {["AI Disease Detection", "Farmer Monitoring", "Local Marketplace"].map((item) => (
                <div key={item} className="rounded-2xl border border-green-100 bg-[#F7FBF6] px-4 py-3 text-sm font-black text-[#2F6B3B]">{item}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // ==================== MAIN RETURN ====================
  return (
    <main className="min-h-screen bg-[#F5FAF4] text-[#1E2A1F]">
      {/* FIXED NOTIFICATION - ALWAYS VISIBLE */}
      {message && (
        <div className={"fixed left-1/2 top-20 z-[999] -translate-x-1/2 flex items-center gap-3 rounded-2xl px-8 py-4 text-sm font-black text-white ring-1 ring-white/30 " + (messageTone === "error" ? "bg-red-600 shadow-[0_20px_60px_rgba(220,38,38,0.45)]" : "bg-[#2F6B3B] shadow-[0_20px_60px_rgba(47,107,59,0.5)]")}>
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/25 text-base">{messageTone === "error" ? "✕" : "✓"}</div>
          <span className="font-black">{message}</span>
        </div>
      )}

      <header className="fixed left-0 right-0 top-0 z-50 border-b border-black/5 bg-white/90 shadow-sm shadow-green-900/5 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <button onClick={() => setCurrentView("home")} className="group flex min-w-0 items-center gap-4">
            {/* VERY ZOOMED LOGO */}
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl border border-white/70 bg-white p-2 shadow-lg ring-1 ring-white/60 transition-all duration-500 group-hover:scale-110 group-hover:shadow-xl">
              <img src="/green.png" alt="GreenGuard AI" className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105" />
            </div>
            <div className="min-w-0 text-left">
              <p className="truncate text-xl font-black text-[#2F6B3B] sm:text-2xl">GreenGuard AI</p>
              <p className="hidden text-[10px] font-black uppercase tracking-[2px] text-[#5C6B5D] sm:block">Marketplace</p>
            </div>
          </button>

          <nav className="hidden items-center gap-7 md:flex">
            {[
              { label: "Home", view: "home" as const },
              { label: "Shop", view: "shop" as const },
              ...(!isFarmer ? [{ label: "Checkout", view: "checkout" as const }, { label: "Orders", view: "orders" as const }] : []),
              { label: "About", view: "about" as const },
            ].map((item) => (
              <button key={item.view} onClick={() => setCurrentView(item.view)} className={`group relative py-2 text-sm font-bold transition-colors duration-300 ${currentView === item.view ? "text-[#2F6B3B]" : "text-[#5C6B5D] hover:text-[#2F6B3B]"}`}>
                {item.label}
                <span className={`absolute inset-x-0 -bottom-0.5 h-0.5 origin-left rounded-full bg-[#2F6B3B] transition-all duration-300 ${currentView === item.view ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"}`} />
              </button>
            ))}
            {account && <button onClick={() => router.push("/messages")} className="py-2 text-sm font-bold text-[#5C6B5D] transition hover:text-[#2F6B3B]">Messages</button>}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {!isFarmer && (
              <button onClick={() => setCurrentView("checkout")} className={`group flex h-11 items-center gap-2.5 rounded-full border px-4 text-sm font-black transition-all duration-300 ${currentView === "checkout" ? "border-[#2F6B3B] bg-[#2F6B3B] text-white" : "border-green-100 bg-white text-[#2F6B3B] hover:-translate-y-0.5 hover:bg-green-50"}`}>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13 5.4 5M7 13l-2.3 2.3c-.63.63-.18 1.7.7 1.7H17m0 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" /></svg>
                <span>Cart</span>
                <span className={`flex h-6 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[10px] font-black ${currentView === "checkout" ? "bg-white/20 text-white" : "bg-[#2F6B3B] text-white"}`}>{cartCount}</span>
              </button>
            )}

            {account ? (
              <div className="flex items-center gap-2">
                <div className="hidden rounded-full border border-green-100 bg-white px-4 py-2 lg:block">
                  <p className="text-xs font-black text-[#1E2A1F]">{account.name}</p>
                  <p className="text-[9px] font-black uppercase tracking-[1.5px] text-[#2F6B3B]">{account.role}</p>
                </div>
                <button onClick={handleLogout} className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-100 bg-white text-sm shadow-sm transition hover:border-red-100 hover:bg-red-50">↪</button>
              </div>
            ) : (
              <button onClick={() => { setAuthMode("login"); setAuthOpen(true); }} className="rounded-full bg-[#1E2A1F] px-5 py-2.5 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#2F6B3B]">Login</button>
            )}
          </div>
        </div>
      </header>

      {/* IMPROVED AUTH MODAL WITH VERY ZOOMED LOGO */}
      {authOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#07100B]/70 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/70 bg-white shadow-[0_30px_100px_rgba(7,16,11,0.4)]">
            <div className="p-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/70 bg-white p-3 shadow-lg ring-1 ring-white/60 transition-all duration-500 hover:scale-105">
                    <img src="/green.png" alt="GreenGuard AI" className="h-full w-full object-contain" />
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-[2px] text-[#2F6B3B]">GreenGuard AI</p>
                    <h2 className="text-3xl font-black tracking-tight text-[#1E2A1F]">{authMode === "login" ? "Welcome back" : authMode === "register" ? "Create account" : "Reset password"}</h2>
                  </div>
                </div>
                <button onClick={() => setAuthOpen(false)} className="text-3xl leading-none text-gray-400 hover:text-red-500">×</button>
              </div>

              <form onSubmit={handleAuthSubmit} className="mt-8 space-y-5">
                {authMode === "register" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input autoComplete="given-name" value={authForm.firstName} onChange={(e) => setAuthForm({ ...authForm, firstName: e.target.value })} placeholder="First Name" aria-label="First Name" required className="w-full rounded-2xl border border-green-100 bg-[#F7FBF6] px-5 py-4 text-sm font-bold outline-none focus:border-[#2F6B3B] focus:bg-white" />
                    <input autoComplete="family-name" value={authForm.lastName} onChange={(e) => setAuthForm({ ...authForm, lastName: e.target.value })} placeholder="Last Name" aria-label="Last Name" required className="w-full rounded-2xl border border-green-100 bg-[#F7FBF6] px-5 py-4 text-sm font-bold outline-none focus:border-[#2F6B3B] focus:bg-white" />
                  </div>
                )}
                <input type="email" value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} placeholder="Email" className="w-full rounded-2xl border border-green-100 bg-[#F7FBF6] px-6 py-4 text-sm font-bold outline-none focus:border-[#2F6B3B] focus:bg-white" />
                {authMode !== "reset" && <input type="password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} placeholder="Password" className="w-full rounded-2xl border border-green-100 bg-[#F7FBF6] px-6 py-4 text-sm font-bold outline-none focus:border-[#2F6B3B] focus:bg-white" />}
                <button type="submit" disabled={authLoading} className="mt-3 w-full rounded-full bg-[#2F6B3B] py-4 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-[#1E2A1F] disabled:opacity-60">
                  {authLoading ? "Please wait..." : authMode === "login" ? "Login" : authMode === "register" ? "Create Account" : "Send Reset Link"}
                </button>
              </form>

              <div className="mt-6 flex justify-center gap-4 text-sm font-bold text-[#2F6B3B]">
                {authMode !== "login" && <button onClick={() => setAuthMode("login")} className="hover:text-[#1E2A1F] hover:underline">Login</button>}
                {authMode !== "register" && <button onClick={() => setAuthMode("register")} className="hover:text-[#1E2A1F] hover:underline">Register</button>}
                {authMode !== "reset" && <button onClick={() => setAuthMode("reset")} className="hover:text-[#1E2A1F] hover:underline">Forgot Password</button>}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl overflow-hidden rounded-[32px] bg-white shadow-2xl">
            <div className="relative h-72 bg-cover bg-center" style={{ backgroundImage: `url(${selectedProduct.image})` }}>
              {Number(selectedProduct.stock) <= 0 && (
                <div role="img" aria-label={`${selectedProduct.name} is out of stock`} className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#14251a]/75 via-[#2F6B3B]/55 to-[#14251a]/75 px-5 backdrop-blur-[2px]">
                  <div className="flex items-center gap-4 rounded-3xl border border-white/70 bg-white/90 px-7 py-6 text-[#1E2A1F] shadow-2xl backdrop-blur-md sm:px-10">
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700">
                      <svg className="h-9 w-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l2.2 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.4L21 8H7M4 4l16 16" /></svg>
                    </span>
                    <span className="text-left">
                      <span className="block text-xs font-black uppercase tracking-[2px] text-[#718075]">Currently</span>
                      <span className="block text-2xl font-black uppercase leading-tight tracking-wide text-red-800 sm:text-3xl">Out of Stock</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="p-8">
              <div className="flex items-start justify-between gap-5">
                <div>
                  <p className="text-xs font-black uppercase tracking-[2px] text-[#2F6B3B]">{selectedProduct.category}</p>
                  <h2 className="mt-2 text-3xl font-black text-[#1E2A1F]">{selectedProduct.name}</h2>
                <div className="mt-3"><StatusPill text={Number(selectedProduct.stock) <= 0 ? "Out of Stock" : `Stock: ${selectedProduct.stock}`} /></div>
                  <p className="mt-2 text-sm font-bold text-[#5C6B5D]">Farmer: {selectedProduct.farmer}</p>
                </div>
                <button onClick={() => setSelectedProduct(null)} className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 font-black">×</button>
              </div>
              <p className="mt-6 leading-7 text-[#5C6B5D]">{selectedProduct.freshnessInfo}</p>
              <div className="mt-8 flex items-center justify-between">
                <p className="text-4xl font-black text-[#2F6B3B]">₱{selectedProduct.price}</p>
                {!isFarmer && <button onClick={() => { addToCart(selectedProduct); if (Number(selectedProduct.stock) > 0) setSelectedProduct(null); }} disabled={Number(selectedProduct.stock) <= 0} className="rounded-full bg-[#2F6B3B] px-7 py-3.5 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-red-800">{Number(selectedProduct.stock) <= 0 ? "Out of Stock" : "Add to Cart"}</button>}
              </div>
            </div>
          </div>
        </div>
      )}

      <div key={currentView} className="pb-20 pt-24 animate-in fade-in duration-300">
        {renderFarmerTools()}
        {currentView === "home" && renderHome()}
        {currentView === "shop" && renderShop()}
        {currentView === "checkout" && renderCheckout()}
        {currentView === "orders" && renderOrders()}
        {currentView === "about" && renderAbout()}
      </div>

      <footer className="border-t border-black/5 bg-white pb-8 pt-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-4 lg:px-8">
          <div>
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-3xl border border-white/70 bg-white p-2 shadow-sm">
                <img src="/green.png" alt="GreenGuard AI official logo" className="h-full w-full object-contain" />
              </div>
              <h3 className="text-2xl font-black text-[#2F6B3B]">GreenGuard AI</h3>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#5C6B5D]">Premium lettuce marketplace powered by AI.</p>
          </div>
        </div>
        <div className="mx-auto mt-16 max-w-7xl px-4 text-center text-sm text-[#5C6B5D] sm:px-6 lg:px-8">© 2026 GreenGuard AI Capstone Project. All rights reserved.</div>
      </footer>
    </main>
  );
}

// ==================== HELPER COMPONENTS ====================
function WeatherMetric({ label, value }: { label: string; value: string; }) {
  return (
    <div className="rounded-2xl bg-[#F7FBF6] p-4">
      <p className="text-[10px] font-black uppercase tracking-[2px] text-[#5C6B5D]">{label}</p>
      <p className="mt-1 text-sm font-black text-[#1E2A1F]">{value}</p>
    </div>
  );
}

function FarmerStat({ label, value }: { label: string; value: number; }) {
  return (
    <div className="rounded-2xl border border-green-100 bg-white p-4 shadow-sm">
      <p className="text-3xl font-black text-[#2F6B3B]">{value}</p>
      <p className="mt-1 text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">{label}</p>
    </div>
  );
}

function FarmerSummaryCard({ label, value }: { label: string; value: string; }) {
  return (
    <div className="rounded-[24px] border border-green-100 bg-[#F7FBF6] p-5">
      <p className="text-2xl font-black text-[#2F6B3B]">{value}</p>
      <p className="mt-1 text-xs font-black uppercase tracking-[2px] text-[#5C6B5D]">{label}</p>
    </div>
  );
}

function StatusPill({ text }: { text: string; }) {
  return (
    <span className={`rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[1px] ${statusTone(text)}`}>{text}</span>
  );
}
