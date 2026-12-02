import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { subscriptionApi } from '../services/api';

const SubscriptionContext = createContext();

// Helper to dynamically load Razorpay Checkout script
const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.warn('Razorpay SDK could not be loaded from CDN (offline/blocked). Demo simulation mode is ready.');
      resolve(false);
    };
    document.body.appendChild(script);
  });
};

export const SubscriptionProvider = ({ children }) => {
  const { user } = useAuth();
  const [isPro, setIsPro] = useState(false);
  const [subscription, setSubscription] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [demoCheckoutOrder, setDemoCheckoutOrder] = useState(null);
  const [notification, setNotification] = useState(null);

  // Fetch subscription status whenever user changes
  const fetchStatus = useCallback(async () => {
    if (!user?.id) {
      setIsPro(false);
      setSubscription(null);
      setLoading(false);
      return;
    }

    try {
      const res = await subscriptionApi.getStatus(user.id);
      const data = res.data || {};
      setIsPro(Boolean(data.is_pro));
      setSubscription(data);
    } catch (err) {
      console.warn('Could not fetch subscription status:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  // Load plans on mount
  useEffect(() => {
    subscriptionApi.getPlans()
      .then((res) => {
        if (res.data?.plans) {
          setPlans(res.data.plans);
        }
      })
      .catch((err) => console.warn('Could not load subscription plans:', err));
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const openUpgradeModal = () => setIsModalOpen(true);
  const closeUpgradeModal = () => {
    setDemoCheckoutOrder(null);
    setIsModalOpen(false);
  };

  // Razorpay Checkout Trigger
  const subscribeWithRazorpay = async (planId = 'pro_monthly') => {
    if (!user) {
      alert('Please log in first to upgrade to MediGuard Pro.');
      return;
    }

    setProcessing(true);

    try {
      // 1. Create order on backend
      const orderRes = await subscriptionApi.createOrder(user.id, planId);
      const order = orderRes.data;

      // 2. If running in Demo Mode or placeholder key, launch interactive Razorpay Demo Checkout
      const isDemoGateway =
        order?.demo_mode !== false ||
        !order?.key_id ||
        order.key_id === 'rzp_test_MediGuard2026';

      if (isDemoGateway) {
        setDemoCheckoutOrder(order);
        setProcessing(false);
        return;
      }

      // 3. Otherwise load live Razorpay SDK for registered merchant accounts
      const sdkReady = await loadRazorpayScript();

      if (sdkReady && window.Razorpay) {
        const options = {
          key: order.key_id,
          amount: order.amount,
          currency: order.currency || 'INR',
          name: 'MediGuard AI',
          description: `${order.plan_name} — Medication Safety Shield`,
          order_id: order.order_id,
          prefill: {
            name: user.name || 'Patient',
            email: user.email || 'patient@mediguard.ai',
            contact: '9876543210'
          },
          notes: {
            user_id: user.id,
            plan_id: planId
          },
          theme: {
            color: '#0d9488'
          },
          handler: async (response) => {
            try {
              const verifyRes = await subscriptionApi.verifyPayment({
                user_id: user.id,
                plan_id: planId,
                razorpay_order_id: response.razorpay_order_id || order.order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature || 'demo_signature_rzp'
              });

              if (verifyRes.data?.success) {
                setIsPro(true);
                await fetchStatus();
                setIsModalOpen(false);
                setNotification({
                  type: 'success',
                  message: 'Success! Welcome to MediGuard Pro! Your safety shield is now active.'
                });
              }
            } catch (vErr) {
              console.error('Payment verification error:', vErr);
              alert('Verification notice: ' + (vErr.response?.data?.detail || vErr.message));
            } finally {
              setProcessing(false);
            }
          },
          modal: {
            ondismiss: () => {
              setProcessing(false);
            }
          }
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', (failResp) => {
          console.warn('Payment failed:', failResp);
          alert(`Payment unsuccessful: ${failResp.error?.description || 'Cancelled'}`);
          setProcessing(false);
        });
        rzp.open();
      } else {
        setDemoCheckoutOrder(order);
      }
    } catch (err) {
      console.error('Checkout error:', err);
      await simulateDemoPayment(planId);
    } finally {
      setProcessing(false);
    }
  };

  // Complete interactive Razorpay Demo Checkout verification
  const completeDemoCheckout = async (paymentData) => {
    if (!user || !demoCheckoutOrder) return null;
    const verifyRes = await subscriptionApi.verifyPayment({
      user_id: user.id,
      plan_id: demoCheckoutOrder.plan_id,
      razorpay_order_id: paymentData.razorpay_order_id,
      razorpay_payment_id: paymentData.razorpay_payment_id,
      razorpay_signature: paymentData.razorpay_signature
    });

    if (verifyRes.data?.success) {
      setIsPro(true);
      await fetchStatus();
      setNotification({
        type: 'success',
        message: verifyRes.data.message || 'MediGuard Pro has been unlocked for your account.'
      });
    }
    return verifyRes.data;
  };

  const closeDemoCheckout = (paymentCompleted = false) => {
    setDemoCheckoutOrder(null);
    if (paymentCompleted) {
      setIsModalOpen(false);
    }
  };

  // 1-Click Instant Demo Payment Simulator
  const simulateDemoPayment = async (planId = 'pro_monthly', existingOrderId = null) => {
    if (!user) return;
    setProcessing(true);

    try {
      let orderId = existingOrderId;
      if (!orderId) {
        const orderRes = await subscriptionApi.createOrder(user.id, planId);
        orderId = orderRes.data?.order_id;
      }

      const mockPaymentId = `pay_demo_${Math.random().toString(36).substring(2, 10)}`;
      const mockSignature = `demo_signature_${Date.now()}`;

      const verifyRes = await subscriptionApi.verifyPayment({
        user_id: user.id,
        plan_id: planId,
        razorpay_order_id: orderId,
        razorpay_payment_id: mockPaymentId,
        razorpay_signature: mockSignature
      });

      if (verifyRes.data?.success) {
        setIsPro(true);
        await fetchStatus();
        setIsModalOpen(false);
        setNotification({
          type: 'success',
          message: `✨ Demo Payment Verified! MediGuard Pro has been unlocked for your account.`
        });
      }
    } catch (err) {
      console.error('Simulation error:', err);
      alert('Simulation error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setProcessing(false);
    }
  };

  // Revert back to Free tier
  const cancelSubscription = async () => {
    if (!user) return;
    if (!window.confirm('Do you want to revert to the Free tier for testing demo mode?')) return;

    setProcessing(true);
    try {
      await subscriptionApi.cancel(user.id);
      setIsPro(false);
      await fetchStatus();
      setNotification({
        type: 'info',
        message: 'Subscription reset to Free tier.'
      });
    } catch (err) {
      console.error('Cancel error:', err);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <SubscriptionContext.Provider value={{
      isPro,
      subscription,
      plans,
      loading,
      processing,
      isModalOpen,
      demoCheckoutOrder,
      openUpgradeModal,
      closeUpgradeModal,
      subscribeWithRazorpay,
      completeDemoCheckout,
      closeDemoCheckout,
      simulateDemoPayment,
      cancelSubscription,
      refreshSubscription: fetchStatus,
      notification,
      clearNotification: () => setNotification(null)
    }}>
      {children}
    </SubscriptionContext.Provider>
  );
};

export const useSubscription = () => useContext(SubscriptionContext);
