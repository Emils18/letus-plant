import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

type CheckoutItem = {
  productId: number;
  productName?: string;
  price?: number;
  quantity: number;
};

function getBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    return "";
  }

  return authorization.slice(7).trim();
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const userId = searchParams.get("userId");

  try {
    if (type === "gcash-payment-details") {
      const token = getBearerToken(request);
      if (!token) return json({ success: false, message: "Sign in to view payment details." }, 401);
      const buyerClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: { user }, error: authError } = await buyerClient.auth.getUser(token);
      if (authError || !user) return json({ success: false, message: "Your session expired. Sign in again." }, 401);
      const { data: profile, error: profileError } = await buyerClient.from("users").select("*").eq("id", user.id).maybeSingle();
      if (profileError) throw profileError;
      if (String(profile?.role || "").toLowerCase() !== "buyer") return json({ success: false, message: "Only buyers can view these details." }, 403);
      const { data: order, error: orderError } = await buyerClient.from("orders")
        .select("*")
        .eq("id", new URL(request.url).searchParams.get("orderId") || "")
        .eq("user_id", user.id)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!order || order.payment_method !== "GCash") return json({ success: false, message: "GCash details are unavailable for this order." }, 404);
      if (String(order.status).toLowerCase() !== "pending" || String(order.payment_status || "Unpaid").toLowerCase() === "paid") {
        return json({ success: false, message: "GCash details are available only while this order is awaiting payment or farmer confirmation." }, 409);
      }
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!key) return json({ success: false, message: "GCash is not configured." }, 503);
      const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: farmer, error: farmerError } = await admin.from("users")
        .select("*").eq("id", order.farmer_id).maybeSingle();
      if (farmerError) throw farmerError;
      if (!farmer || String((farmer as any).role).toLowerCase() !== "farmer" || !(farmer as any).gcash_number || !(farmer as any).gcash_qr_data_url) {
        return json({ success: false, message: "This farmer has not set up GCash yet." }, 409);
      }
      return json({ success: true, data: { farmerName: farmer.full_name || "Farmer", number: (farmer as any).gcash_number, qr: (farmer as any).gcash_qr_data_url, amount: Number(order.total_amount || 0), paymentStatus: order.payment_status || "Unpaid" } });
    }

    if (type === "products") {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const products = (data || []).map((product) => ({
  id: product.id,
  name: product.name,
  farmer: product.farmer || product.farmer_name || "",
  farmerId: product.farmer_id || null,
  location: product.location || null,
  category: product.category || "",
  price: Number(product.price ?? 0),
  stock: Number(product.stock ?? 0),
  status: Number(product.stock ?? 0) > 0 ? "Available" : "Out of Stock",
  image: product.image || product.image_url || "",
  freshnessInfo:
    product.freshnessInfo ||
    product.freshness_info ||
    product.description ||
    "",
  createdAt: product.created_at,
}));

      return json({ success: true, data: products });
    }

    if (type === "orders") {
      let query = supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (userId) {
        query = query.eq("user_id", userId);
      }

      const { data, error } = await query;

      if (error) throw error;

      const orders = (data || []).map((order) => ({
        id: order.id,
        orderCode: order.order_code || null,
        date: order.created_at,
        fullName: order.shipping_name,
        email: order.email,
        phone: order.shipping_phone,
        address: order.shipping_address,
        city: order.city,
        postalCode: order.postal_code,
        paymentMethod: order.payment_method,
        deliveryMethod: order.delivery_method,
        total_amount: Number(order.total_amount || 0),
        status: order.status || "Pending",
        delivery_status: order.delivery_status || "Pending",
        payment_status: order.payment_status || "Unpaid",
        gcash_accepted_at: order.gcash_accepted_at || null,
        proof_image_url: order.proof_image_url || order.delivery_proof_url || null,
        items: (order.order_items || []).map((item: { product_id?: number; product_name?: string; price?: number | string; quantity?: number | string; subtotal?: number | string }) => ({
          productId: item.product_id,
          productName: item.product_name,
          price: Number(item.price || 0),
          quantity: Number(item.quantity || 0),
          subtotal: Number(item.subtotal || 0),
        })),
      }));

      return json({ success: true, data: orders });
    }

    return json({ success: false, message: "Invalid GET type" }, 400);
  } catch (error) {
    return json(
      {
        success: false,
        message: "Server error",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      500
    );
  }
}

export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  try {
    const body = await request.json();

    if (type === "save-farmer-gcash" || type === "buyer-mark-gcash-sent" || type === "farmer-confirm-gcash" || type === "buyer-cancel-unpaid-order") {
      const token = getBearerToken(request);
      if (!token) return json({ success: false, message: "Sign in to continue." }, 401);
      const actor = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: { user }, error: authError } = await actor.auth.getUser(token);
      if (authError || !user) return json({ success: false, message: "Your session expired. Sign in again." }, 401);
      const { data: profile, error: profileError } = await actor.from("users").select("*").eq("id", user.id).maybeSingle();
      if (profileError) throw profileError;
      const role = String(profile?.role || "").toLowerCase();

      if (type === "save-farmer-gcash") {
        if (role !== "farmer") return json({ success: false, message: "Only farmer accounts can save GCash details." }, 403);
        const number = String(body.number || "").replace(/[\s-]/g, "");
        const qr = String(body.qr || "");
        if (!/^(09\d{9}|\+639\d{9})$/.test(number)) return json({ success: false, message: "Enter a valid Philippine GCash number." }, 400);
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(qr) || qr.length > 420000) return json({ success: false, message: "Use a PNG, JPG, or WEBP QR image under 300 KB." }, 400);
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) return json({ success: false, message: "Farmer GCash settings are not configured." }, 503);
        const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error } = await admin.from("users").update({ gcash_number: number, gcash_qr_data_url: qr }).eq("id", user.id);
        if (error) throw error;
        return json({ success: true });
      }

      const buyerAction = type === "buyer-mark-gcash-sent" || type === "buyer-cancel-unpaid-order";
      if (role !== (buyerAction ? "buyer" : "farmer")) return json({ success: false, message: "This account cannot update that order." }, 403);
      let proofUrl = null;
          if (type === "farmer-confirm-gcash" && body.proof_base64) {
            try {
              const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
              if (key) {
                const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
                const buffer = Buffer.from(body.proof_base64.split(",")[1], "base64");
                const filename = `proof_${body.orderId}_${Date.now()}.jpg`;
                const { error: uploadErr } = await admin.storage.from("payment-proofs").upload(filename, buffer, { contentType: "image/jpeg" });
                if (!uploadErr) {
                  const { data: publicUrl } = admin.storage.from("payment-proofs").getPublicUrl(filename);
                  proofUrl = publicUrl.publicUrl;
                }
              }
            } catch (e) { console.error("Upload failed", e); }
          }

          let proofUrl = null;
      if (type === "farmer-confirm-gcash" && body.proof_base64) {
        try {
          const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (key) {
            const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
            const buffer = Buffer.from(body.proof_base64.split(",")[1], "base64");
            const filename = `proof_${body.orderId}_${Date.now()}.jpg`;
            const { error: uploadErr } = await admin.storage.from("payment-proofs").upload(filename, buffer, { contentType: "image/jpeg" });
            if (!uploadErr) {
              const { data: publicUrl } = admin.storage.from("payment-proofs").getPublicUrl(filename);
              proofUrl = publicUrl.publicUrl;
            }
          }
        } catch (e) { console.error("Upload failed", e); }
      }

      const { data: changed, error } = await actor.rpc(
        type === "buyer-mark-gcash-sent"
          ? "buyer_mark_gcash_sent"
          : type === "farmer-confirm-gcash"
            ? "farmer_confirm_gcash_received"
            : "buyer_cancel_unpaid_order",
        { p_order_id: String(body.orderId || "") },
      );
      if (error) throw error;

      if (type === "farmer-confirm-gcash") {
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (key) {
          const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
          await admin.from("orders").update({
            payment_reference: body.reference || null,
            payment_proof_url: proofUrl
          }).eq("id", body.orderId);
        }
      }
      if (!changed) return json({ success: false, message: type === "buyer-mark-gcash-sent" ? "This order is no longer awaiting GCash payment." : type === "farmer-confirm-gcash" ? "Check that the transfer is received and the products are still available before confirming." : "This order can no longer be cancelled." }, 409);
      if (type === "buyer-mark-gcash-sent") {
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (key) {
          const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
          const { data: order } = await admin.from("orders").select("*").eq("id", String(body.orderId || "")).eq("user_id", user.id).maybeSingle();
          if (order?.farmer_id) {
            const { error: notificationError } = await admin.from("notifications").insert({
              user_id: order.farmer_id,
              order_id: String(body.orderId || ""),
              title: "Verify GCash Payment",
              message: `${order.shipping_name || "A buyer"} says they sent the GCash payment. Verify it in your GCash account before confirming.`,
              type: "new_order",
              is_read: false,
            });
            if (notificationError) console.error("GCASH VERIFICATION NOTIFICATION FAILED:", notificationError.message);
          }
        }
      }
      if (type === "farmer-confirm-gcash") {
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (key) {
          const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
          const { data: order } = await admin.from("orders").select("*").eq("id", String(body.orderId || "")).eq("farmer_id", user.id).maybeSingle();
          if (order?.user_id) {
            const { error: notificationError } = await admin.from("notifications").insert({
              user_id: order.user_id,
              order_id: String(body.orderId || ""),
              title: "GCash Payment Confirmed",
              message: `The farmer confirmed payment for order ${order.order_code || body.orderId}. The order is now confirmed and ready to prepare.`,
              type: "delivery_update",
              is_read: false,
            });
            if (notificationError) console.error("GCASH CONFIRMATION NOTIFICATION FAILED:", notificationError.message);
          }
        }
      }
      return json({ success: true, paymentStatus: type === "buyer-mark-gcash-sent" ? "Awaiting Farmer Confirmation" : type === "farmer-confirm-gcash" ? "Paid" : undefined, cancelled: type === "buyer-cancel-unpaid-order" });
    }

    if (type === "create-order") {
      const {
        fullName,
        email,
        phone,
        address,
        city,
        postalCode,
        paymentMethod,
        deliveryMethod,
        items,
      } = body;

      const accessToken = getBearerToken(request);

      if (!accessToken) {
        return json(
          {
            success: false,
            message: "You must be logged in to place an order.",
          },
          401
        );
      }

      const buyerClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${accessToken}` } },
        },
      );

      // Verify the signed-in user from the access token. Do not trust user IDs from the frontend.
      const {
        data: { user: authenticatedUser },
        error: authError,
      } = await buyerClient.auth.getUser(accessToken);

      if (authError || !authenticatedUser) {
        return json(
          {
            success: false,
            message: "Your session is invalid or expired. Please log in again.",
          },
          401
        );
      }

      const { data: profile, error: profileError } = await buyerClient
        .from("users")
        .select("*")
        .eq("id", authenticatedUser.id)
        .maybeSingle();

      if (profileError) throw profileError;

      const role = String(
        profile?.role || authenticatedUser.user_metadata?.role || ""
      ).toLowerCase();

      if (role !== "buyer") {
        return json(
          {
            success: false,
            message: "Only buyer accounts can place marketplace orders.",
          },
          403
        );
      }

      if (
        !fullName ||
        !email ||
        !phone ||
        !paymentMethod ||
        !deliveryMethod ||
        !Array.isArray(items) ||
        items.length === 0
      ) {
        return json(
          {
            success: false,
            message: "Missing required checkout fields.",
          },
          400
        );
      }

      if (deliveryMethod !== "Delivery" && deliveryMethod !== "Pickup") {
        return json(
          {
            success: false,
            message: "Invalid delivery method.",
          },
          400
        );
      }

      const validPaymentMethod = paymentMethod === "GCash" ||
        (deliveryMethod === "Delivery" && paymentMethod === "Cash on Delivery") ||
        (deliveryMethod === "Pickup" && paymentMethod === "Cash on Pickup");

      if (!validPaymentMethod) {
        return json(
          { success: false, message: "Choose GCash or the cash method that matches your delivery option." },
          400
        );
      }

      if (
        deliveryMethod === "Delivery" &&
        (!address || !city || !postalCode)
      ) {
        return json(
          {
            success: false,
            message: "Please provide your full delivery address.",
          },
          400
        );
      }

      // Combine duplicate product entries before checking stock.
      const requestedQuantities = new Map<number, number>();

      for (const item of items as CheckoutItem[]) {
        const productId = Number(item.productId);
        const quantity = Number(item.quantity);

        if (
          !Number.isInteger(productId) ||
          productId <= 0 ||
          !Number.isInteger(quantity) ||
          quantity <= 0
        ) {
          return json(
            {
              success: false,
              message: "Invalid order item detected.",
            },
            400
          );
        }

        requestedQuantities.set(
          productId,
          (requestedQuantities.get(productId) || 0) + quantity
        );
      }

      if (paymentMethod === "GCash") {
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) return json({ success: false, message: "GCash checkout is not configured." }, 503);
        const ids = Array.from(requestedQuantities.keys());
        const { data: products, error: productsError } = await buyerClient.from("products").select("*").in("id", ids);
        if (productsError) throw productsError;
        const farmers = Array.from(new Set((products || []).map((row) => String(row.farmer_id || "")).filter(Boolean)));
        if (farmers.length !== 1) return json({ success: false, message: "Checkout one farmer's products at a time for GCash." }, 409);
        const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
        const { data: farmer, error: farmerError } = await admin.from("users").select("*").eq("id", farmers[0]).maybeSingle();
        if (farmerError) throw farmerError;
        if (!farmer || String((farmer as any).role).toLowerCase() !== "farmer" || !(farmer as any).gcash_number || !(farmer as any).gcash_qr_data_url) {
          return json({ success: false, message: "This farmer has not set up GCash yet. Choose cash or contact the farmer." }, 409);
        }
      }

      const { data: placedOrders, error: orderError } = await buyerClient.rpc("place_marketplace_order", {
        p_contact: {
          email,
          shipping_name: fullName,
          shipping_phone: phone,
          shipping_address: address,
          city,
          postal_code: postalCode,
          payment_method: paymentMethod,
          delivery_method: deliveryMethod,
        },
        p_items: Array.from(requestedQuantities, ([product_id, quantity]) => ({ product_id, quantity })),
        p_single_farmer: true,
      });

      if (orderError) {
        console.error("PLACE MARKETPLACE ORDER FAILED:", orderError.code, orderError.message);

        if (orderError.code === "PGRST202" || orderError.code === "42883") {
          return json(
            {
              success: false,
              message: "Checkout is not configured on the database yet. Apply the checkout migration, then try again.",
            },
            503
          );
        }

        const status = orderError.code === "22023" ? 409 : orderError.code === "42501" ? 403 : 500;
        return json({ success: false, message: orderError.message }, status);
      }
      const orderData = placedOrders?.[0];
      if (!orderData) throw new Error("The order was not created.");

      const { error: notificationError } = await buyerClient
        .from("notifications")
        .insert({
          user_id: orderData.farmer_id,
          order_id: orderData.id,
          title: paymentMethod === "GCash" ? "GCash Order Request" : "New Order",
          message: paymentMethod === "GCash" ? "A buyer placed a GCash order. They can pay using your saved QR code or number; verify the transfer before confirming receipt." : "Someone ordered your product.",
          type: "new_order",
          is_read: false,
        });
      if (notificationError) console.error("CREATE NOTIFICATION FAILED:", notificationError.message);

      return json({
        success: true,
        message: "Order placed successfully",
        data: orderData,
      });
    }

    return json({ success: false, message: "Invalid POST type" }, 400);
  } catch (error) {
    console.error("API Error:", error);

    return json(
      {
        success: false,
        message: "Server error. Check console.",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      500
    );
  }
}
