import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'notification_service.dart';

class CheckoutResult {
  final bool success;
  final String? error;
  final int orderCount;

  const CheckoutResult({
    required this.success,
    this.error,
    this.orderCount = 0,
  });
}

class ProofUploadResult {
  final bool success;
  final String? error;
  final String? imageUrl;

  const ProofUploadResult({required this.success, this.error, this.imageUrl});
}

class OrderService {
  final SupabaseClient supabase = Supabase.instance.client;
  final NotificationService _notificationService = NotificationService();

  Future<List<Map<String, dynamic>>> getBuyerOrders() async {
    final user = supabase.auth.currentUser;

    if (user == null) return [];

    try {
      final data = await supabase
          .from('orders')
          .select('''
            *,
            order_items(
              *,
              products(
                id,
                name,
                image_url,
                image,
                farmer_id,
                farmer,
                farmer_name
              )
            )
          ''')
          .eq('user_id', user.id)
          .order('created_at', ascending: false);

      return List<Map<String, dynamic>>.from(data);
    } on PostgrestException catch (e) {
      print('getBuyerOrders database error: ${e.message}');
      return [];
    } catch (e) {
      print('getBuyerOrders error: $e');
      return [];
    }
  }

  Future<String?> cancelUnpaidBuyerOrder(String orderId) async {
    try {
      final changed = await supabase.rpc(
        'buyer_cancel_unpaid_order',
        params: {'p_order_id': orderId},
      );
      if (changed != true) {
        return 'This order can no longer be cancelled. It may already be paid or processing.';
      }
      return null;
    } on PostgrestException catch (error) {
      return error.message;
    } catch (error) {
      return 'Could not cancel this order: $error';
    }
  }

  Future<String?> confirmGcashReceived(String orderId) async {
    try {
      final changed = await supabase.rpc(
        'farmer_confirm_gcash_received',
        params: {'p_order_id': orderId},
      );
      if (changed != true) {
        return 'Confirm the transfer and check product availability before continuing.';
      }
      return null;
    } on PostgrestException catch (error) {
      return error.message;
    } catch (error) {
      return 'Could not confirm the GCash transfer: $error';
    }
  }

  Future<String?> buyerNotifyGcashPayment(String orderId) async {
    try {
      final changed = await supabase.rpc(
        'buyer_notify_gcash_payment',
        params: {'p_order_id': orderId},
      );
      if (changed != true) return 'Could not notify farmer. Order is not Unpaid.';
      return null;
    } on PostgrestException catch (e) {
      return e.message;
    } catch (e) {
      return 'Could not notify farmer: $e';
    }
  }

  Future<String?> confirmGcashReceivedWithProof(
    String orderId, {
    String? reference,
    String? proofUrl,
  }) async {
    try {
      dynamic changed;
      try {
        changed = await supabase.rpc(
          'farmer_confirm_gcash_received',
          params: {
            'p_order_id': orderId,
            if (reference != null && reference.isNotEmpty) 'p_reference': reference,
            if (proofUrl != null && proofUrl.isNotEmpty) 'p_proof_url': proofUrl,
          },
        );
      } on PostgrestException {
        changed = await supabase.rpc(
          'farmer_confirm_gcash_received',
          params: {'p_order_id': orderId},
        );
        try {
          await supabase.from('orders').update({
            if (reference != null && reference.isNotEmpty) 'payment_reference': reference,
            if (proofUrl != null && proofUrl.isNotEmpty) 'payment_proof_url': proofUrl,
          }).eq('id', orderId);
        } catch (_) {}
      }
      if (changed != true) return 'Order is not ready to confirm.';
      return null;
    } on PostgrestException catch (e) {
      return e.message;
    } catch (e) {
      return 'Could not confirm: $e';
    }
  }

  Future<List<Map<String, dynamic>>> getFarmerOrders() async {
    final user = supabase.auth.currentUser;

    if (user == null) return [];

    try {
      final data = await supabase
          .from('orders')
          .select('''
            *,
            order_items(
              *,
              products(
                id,
                name,
                image_url,
                image,
                farmer_id,
                farmer,
                farmer_name
              )
            )
          ''')
          .eq('farmer_id', user.id)
          .order('created_at', ascending: false);

      return List<Map<String, dynamic>>.from(data);
    } on PostgrestException catch (e) {
      print('getFarmerOrders database error: ${e.message}');
      return [];
    } catch (e) {
      print('getFarmerOrders error: $e');
      return [];
    }
  }

  Future<Map<String, dynamic>?> getFarmerOrderById(String orderId) async {
    final user = supabase.auth.currentUser;
    if (user == null) return null;

    try {
      final data = await supabase
          .from('orders')
          .select('''
            *,
            order_items(
              *,
              products(
                id,
                name,
                image_url,
                image,
                farmer_id,
                farmer,
                farmer_name
              )
            )
          ''')
          .eq('farmer_id', user.id)
          .eq('id', orderId)
          .maybeSingle();

      return data == null ? null : Map<String, dynamic>.from(data);
    } catch (error) {
      print('getFarmerOrderById error: $error');
      return null;
    }
  }

  Future<CheckoutResult> checkoutCart({
    required List<Map<String, dynamic>> cartItems,
    required String shippingName,
    required String shippingPhone,
    required String shippingAddress,
    required String paymentMethod,
  }) async {
    final user = supabase.auth.currentUser;

    if (user == null) {
      return const CheckoutResult(
        success: false,
        error: 'Please login before checkout.',
      );
    }

    if (cartItems.isEmpty) {
      return const CheckoutResult(success: false, error: 'Your cart is empty.');
    }

    final cleanName = shippingName.trim();
    final cleanPhone = shippingPhone.trim();
    final cleanAddress = shippingAddress.trim();

    const cleanPayment = 'To be agreed in person';

    if (cleanName.isEmpty || cleanPhone.isEmpty || cleanAddress.isEmpty) {
      return const CheckoutResult(
        success: false,
        error: 'Please complete shipping details.',
      );
    }

    try {
      // ==========================================================
      // GET PRODUCT IDS FROM CART
      // ==========================================================

      final List<int> productIds = [];

      for (final item in cartItems) {
        final int productId = _toInt(item['id']);

        if (productId <= 0) {
          return const CheckoutResult(
            success: false,
            error: 'Invalid product detected.',
          );
        }

        if (!productIds.contains(productId)) {
          productIds.add(productId);
        }
      }

      // ==========================================================
      // GET CURRENT PRODUCTS FROM SUPABASE
      // ==========================================================

      final response = await supabase
          .from('products')
          .select('id, name, price, stock, farmer_id, archived_at, status')
          .inFilter('id', productIds);

      final List<Map<String, dynamic>> databaseProducts =
          List<Map<String, dynamic>>.from(response);

      if (databaseProducts.length != productIds.length) {
        return const CheckoutResult(
          success: false,
          error: 'One or more products are no longer available.',
        );
      }

      // ==========================================================
      // BUILD VALIDATED CART USING DATABASE VALUES
      // ==========================================================

      final List<Map<String, dynamic>> validatedItems = [];

      for (final cartItem in cartItems) {
        final int productId = _toInt(cartItem['id']);

        final int quantity = _toInt(cartItem['quantity']);

        if (quantity <= 0) {
          return const CheckoutResult(
            success: false,
            error: 'Invalid quantity.',
          );
        }

        final Map<String, dynamic> databaseProduct = databaseProducts
            .firstWhere((product) => _toInt(product['id']) == productId);

        final int currentStock = _toInt(databaseProduct['stock']);
        final String productName =
            databaseProduct['name']?.toString() ?? 'Lettuce Product';

        if (databaseProduct['archived_at'] != null ||
            databaseProduct['status']?.toString().toLowerCase() == 'unlisted') {
          return CheckoutResult(
            success: false,
            error: '$productName is no longer available for purchase.',
          );
        }

        final double currentPrice = _toDouble(databaseProduct['price']);

        final String farmerId =
            databaseProduct['farmer_id']?.toString().trim() ?? '';

        if (farmerId.isEmpty) {
          return CheckoutResult(
            success: false,
            error: '$productName has no farmer owner.',
          );
        }

        if (currentStock < quantity) {
          return CheckoutResult(
            success: false,
            error:
                'Not enough stock for $productName. '
                'Available: $currentStock',
          );
        }

        validatedItems.add({
          'id': productId,
          'name': productName,
          'price': currentPrice,
          'quantity': quantity,
          'stock': currentStock,
          'farmer_id': farmerId,
        });
      }

      // ==========================================================
      // GROUP BY FARMER
      // ==========================================================

      final Map<String, List<Map<String, dynamic>>> groupedByFarmer = {};

      for (final item in validatedItems) {
        final String farmerId = item['farmer_id'].toString();

        groupedByFarmer.putIfAbsent(farmerId, () => []);

        groupedByFarmer[farmerId]!.add(item);
      }

      int createdOrders = 0;

      // ==========================================================
      // CREATE ORDERS
      // ==========================================================

      for (final entry in groupedByFarmer.entries) {
        final String farmerId = entry.key;

        final List<Map<String, dynamic>> items = entry.value;

        final double totalAmount = items.fold<double>(0, (sum, item) {
          return sum + (_toDouble(item['price']) * _toInt(item['quantity']));
        });

        final insertedOrder = await supabase
            .from('orders')
            .insert({
              'order_code': _generateOrderCode(),
              'user_id': user.id,
              'farmer_id': farmerId,
              'email': user.email,
              'status': 'Pending',
              'shipping_name': cleanName,
              'shipping_phone': cleanPhone,
              'shipping_address': cleanAddress,
              'city': 'Cebu City',
              'postal_code': '6000',
              'payment_method': cleanPayment,
              'payment_status': 'Unpaid',
              'delivery_method': 'Delivery',
              'delivery_status': 'Pending',
              'total_amount': totalAmount,
              'confirmed_received': false,
              'updated_at': DateTime.now().toIso8601String(),
            })
            .select('id')
            .single();

        final String orderId = insertedOrder['id'].toString();

        // ========================================================
        // ORDER ITEMS
        // ========================================================

        final orderItems = items.map((item) {
          final double price = _toDouble(item['price']);

          final int quantity = _toInt(item['quantity']);

          return {
            'order_id': orderId,
            'product_id': item['id'],
            'product_name': item['name'],
            'quantity': quantity,
            'price': price,
            'price_at_time': price,
            'subtotal': price * quantity,
          };
        }).toList();

        await supabase.from('order_items').insert(orderItems);

        // ========================================================
        // REDUCE STOCK
        // ========================================================

        for (final item in items) {
          final int oldStock = _toInt(item['stock']);

          final int quantity = _toInt(item['quantity']);

          final int newStock = oldStock - quantity;

          if (newStock < 0) {
            return CheckoutResult(
              success: false,
              error:
                  'Stock changed while ordering ${item['name']}. Please try again.',
            );
          }

          await supabase
              .from('products')
              .update({
                'stock': newStock,
                'status': newStock > 0 ? 'Available' : 'Out of Stock',
                'updated_at': DateTime.now().toIso8601String(),
              })
              .eq('id', item['id']);
        }

        // ========================================================
        // NOTIFICATION
        // ========================================================

        final notificationError = await _notificationService.createNotification(
          userId: farmerId,
          orderId: orderId,
          title: 'New Order',
          message: 'Someone ordered your product.',
          type: 'new_order',
        );

        if (notificationError != null) {
          print(
            'CREATE NOTIFICATION FAILED: '
            '$notificationError',
          );
        }

        createdOrders++;
      }

      return CheckoutResult(success: true, orderCount: createdOrders);
    } on PostgrestException catch (e) {
      return CheckoutResult(
        success: false,
        error: 'Database error: ${e.message}',
      );
    } catch (e) {
      return CheckoutResult(success: false, error: 'Checkout error: $e');
    }
  }

  Future<String?> confirmReceived(String orderId) async {
    final user = supabase.auth.currentUser;

    if (user == null) return 'Please login first.';

    try {
      final orderData = await supabase
          .from('orders')
          .select('farmer_id, order_code')
          .eq('id', orderId)
          .eq('user_id', user.id)
          .single();

      await supabase
          .from('orders')
          .update({
            'status': 'Completed',
            'delivery_status': 'Received',
            'payment_status': 'Paid',
            'confirmed_received': true,
            'received_at': DateTime.now().toIso8601String(),
            'updated_at': DateTime.now().toIso8601String(),
          })
          .eq('id', orderId)
          .eq('user_id', user.id);

      final farmerId = orderData['farmer_id']?.toString();
      final orderCode = orderData['order_code']?.toString() ?? orderId;

      if (farmerId != null && farmerId.isNotEmpty) {
        final notificationError = await _notificationService.createNotification(
          userId: farmerId,
          orderId: orderId,
          title: 'Order Received',
          message: 'The buyer confirmed receiving order $orderCode.',
          type: 'confirm_received',
        );

        if (notificationError != null) {
          print(
            'CREATE CONFIRM RECEIVED NOTIFICATION FAILED: $notificationError',
          );
        }
      }

      return null;
    } on PostgrestException catch (e) {
      return 'Database error: ${e.message}';
    } catch (e) {
      return 'Confirm received error: $e';
    }
  }

  Future<String?> updateFarmerOrderStatus({
    required String orderId,
    required String status,
  }) async {
    final user = supabase.auth.currentUser;

    if (user == null) return 'Please login first.';

    try {
      final orderData = await supabase
          .from('orders')
          .select('user_id, order_code')
          .eq('id', orderId)
          .eq('farmer_id', user.id)
          .single();

      await supabase
          .from('orders')
          .update({
            'status': status,
            'delivery_status': status,
            'updated_at': DateTime.now().toIso8601String(),
          })
          .eq('id', orderId)
          .eq('farmer_id', user.id);

      final buyerId = orderData['user_id']?.toString();
      final orderCode = orderData['order_code']?.toString() ?? orderId;

      if (buyerId != null && buyerId.isNotEmpty) {
        final notificationError = await _notificationService.createNotification(
          userId: buyerId,
          orderId: orderId,
          title: 'Order Update',
          message: 'Your order $orderCode is now $status.',
          type: 'delivery_update',
        );

        if (notificationError != null) {
          print('CREATE ORDER UPDATE NOTIFICATION FAILED: $notificationError');
        }
      }

      return null;
    } on PostgrestException catch (e) {
      return 'Database error: ${e.message}';
    } catch (e) {
      return 'Order update error: $e';
    }
  }

  Future<ProofUploadResult> submitDeliveryProof({
    required String orderId,
    required XFile proofImage,
  }) async {
    final user = supabase.auth.currentUser;

    if (user == null) {
      return const ProofUploadResult(
        success: false,
        error: 'Please login first.',
      );
    }

    try {
      final bytes = await proofImage.readAsBytes();
      final extension = _extensionFromName(proofImage.name);
      final path =
          '${user.id}/$orderId-${DateTime.now().millisecondsSinceEpoch}.$extension';

      await supabase.storage
          .from('delivery-proofs')
          .uploadBinary(
            path,
            bytes,
            fileOptions: FileOptions(
              upsert: true,
              contentType: _contentType(extension),
            ),
          );

      final imageUrl = supabase.storage
          .from('delivery-proofs')
          .getPublicUrl(path);

      await supabase
          .from('orders')
          .update({
            'proof_image_url': imageUrl,
            'delivery_proof_url': imageUrl,
            'status': 'Delivered',
            'delivery_status': 'Delivered',
            'updated_at': DateTime.now().toIso8601String(),
          })
          .eq('id', orderId)
          .eq('farmer_id', user.id);

      final orderData = await supabase
          .from('orders')
          .select('user_id, order_code')
          .eq('id', orderId)
          .eq('farmer_id', user.id)
          .single();

      final buyerId = orderData['user_id']?.toString();
      final orderCode = orderData['order_code']?.toString() ?? orderId;

      if (buyerId != null && buyerId.isNotEmpty) {
        final notificationError = await _notificationService.createNotification(
          userId: buyerId,
          orderId: orderId,
          title: 'Order Delivered',
          message: 'Your order $orderCode has been marked as delivered.',
          type: 'delivery_update',
        );

        if (notificationError != null) {
          print('CREATE DELIVERED NOTIFICATION FAILED: $notificationError');
        }
      }

      return ProofUploadResult(success: true, imageUrl: imageUrl);
    } on StorageException catch (e) {
      return ProofUploadResult(
        success: false,
        error: 'Storage error: ${e.message}',
      );
    } on PostgrestException catch (e) {
      return ProofUploadResult(
        success: false,
        error: 'Database error: ${e.message}',
      );
    } catch (e) {
      return ProofUploadResult(success: false, error: 'Proof upload error: $e');
    }
  }

  String _generateOrderCode() {
    final now = DateTime.now();
    return 'ORD-${now.year}${_two(now.month)}${_two(now.day)}-${now.millisecondsSinceEpoch.toString().substring(8)}';
  }

  String _two(int value) {
    return value.toString().padLeft(2, '0');
  }

  String _extensionFromName(String name) {
    final lower = name.toLowerCase();

    if (lower.endsWith('.png')) return 'png';
    if (lower.endsWith('.webp')) return 'webp';
    if (lower.endsWith('.jpeg')) return 'jpeg';

    return 'jpg';
  }

  String _contentType(String extension) {
    if (extension == 'png') return 'image/png';
    if (extension == 'webp') return 'image/webp';
    if (extension == 'jpeg') return 'image/jpeg';

    return 'image/jpeg';
  }

  double _toDouble(dynamic value) {
    if (value is double) return value;
    if (value is int) return value.toDouble();

    return double.tryParse(value?.toString() ?? '0') ?? 0;
  }

  int _toInt(dynamic value) {
    if (value is int) return value;

    return int.tryParse(value?.toString() ?? '0') ?? 0;
  }
}
