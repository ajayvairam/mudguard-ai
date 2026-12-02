import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Smartphone,
  CreditCard,
  Landmark,
  CheckCircle2,
  ArrowLeft,
  Loader2,
  X,
  Copy,
  Check
} from 'lucide-react';

export default function RazorpayDemoCheckout({ order, user, onSuccess, onCancel }) {
  const [method, setMethod] = useState('upi');
  const [upiApp, setUpiApp] = useState('gpay');
  const [upiId, setUpiId] = useState('success@razorpay');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [stage, setStage] = useState('select'); // 'select' | 'processing' | 'success'
  const [receipt, setReceipt] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  if (!order) return null;

  const amountRupees = ((order.amount || 0) / 100).toLocaleString('en-IN');

  const handleConfirmPay = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStage('processing');

    try {
      // Brief realistic authorization pause
      await new Promise((r) => setTimeout(r, 900));

      const paymentId = `pay_demo_${Math.random().toString(36).substring(2, 12)}`;
      const signature = `demo_signature_${Date.now()}`;

      const result = await onSuccess({
        razorpay_order_id: order.order_id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        payment_method: method
      });

      setReceipt({
        paymentId,
        orderId: order.order_id,
        amountRupees,
        planName: order.plan_name,
        message: result?.message || 'MediGuard Pro Guardian unlocked!'
      });
      setStage('success');
    } catch (err) {
      console.error('Demo checkout payment error:', err);
      setErrorMsg(err?.response?.data?.detail || err?.message || 'Verification failed. Please retry.');
      setStage('select');
    }
  };

  const handleCopyId = () => {
    if (receipt?.paymentId && navigator.clipboard) {
      navigator.clipboard.writeText(receipt.paymentId).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs">
      <div
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Razorpay Authentic Header */}
        <div className="bg-[#072654] text-white p-5 relative">
          <button
            type="button"
            onClick={() => onCancel(stage === 'success')}
            disabled={stage === 'processing'}
            className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-40"
            aria-label="Close Razorpay Checkout"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-xl bg-teal-500 flex items-center justify-center text-white shadow-md shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-bold text-white truncate">MediGuard AI</h3>
                <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black uppercase tracking-wider">
                  Test Mode
                </span>
              </div>
              <p className="text-xs text-blue-200 truncate">{order.plan_name}</p>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 flex items-baseline justify-between">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-blue-200 block">Payable Amount</span>
              <span className="text-2xl font-black text-white">₹{amountRupees}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-blue-200 block">Order ID</span>
              <span className="text-[11px] font-mono text-blue-100">{order.order_id}</span>
            </div>
          </div>
        </div>

        {/* Body by Stage */}
        {stage === 'processing' && (
          <div className="p-10 text-center space-y-4">
            <Loader2 className="w-12 h-12 text-[#2b83ea] animate-spin mx-auto" />
            <div>
              <h4 className="text-base font-bold text-slate-900">Authorizing Demo Payment...</h4>
              <p className="text-xs text-slate-500 mt-1">
                Verifying order & HMAC-SHA256 signature with MediGuard Backend
              </p>
            </div>
          </div>
        )}

        {stage === 'success' && receipt && (
          <div className="p-7 text-center space-y-5">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h4 className="text-xl font-black text-slate-900">Payment Successful!</h4>
              <p className="text-xs text-emerald-700 font-semibold mt-1">{receipt.message}</p>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-left space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Plan Activated</span>
                <span className="font-bold text-slate-900">{receipt.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paid</span>
                <span className="font-bold text-slate-900">₹{receipt.amountRupees} (Demo)</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Payment ID</span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="inline-flex items-center space-x-1 font-mono text-[11px] text-slate-800 hover:text-teal-700 cursor-pointer"
                >
                  <span>{receipt.paymentId}</span>
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onCancel(true)}
              className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm transition cursor-pointer"
            >
              Continue to MediGuard Pro
            </button>
          </div>
        )}

        {stage === 'select' && (
          <form onSubmit={handleConfirmPay} className="p-5 space-y-4">
            {/* Customer Info Bar */}
            <div className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <span className="text-slate-600 truncate">{user?.email || 'patient@mediguard.ai'}</span>
              <span className="text-slate-500 font-medium shrink-0 ml-2">+91 98765 43210</span>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {errorMsg}
              </div>
            )}

            {/* Payment Method Tabs */}
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-2">
                Select Demo Payment Method
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'upi', label: 'UPI / QR', icon: Smartphone },
                  { id: 'card', label: 'Card', icon: CreditCard },
                  { id: 'netbanking', label: 'Netbanking', icon: Landmark }
                ].map((item) => {
                  const Icon = item.icon;
                  const active = method === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMethod(item.id)}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center space-y-1 transition cursor-pointer ${
                        active
                          ? 'border-[#2b83ea] bg-blue-50/70 text-[#072654] ring-1 ring-[#2b83ea]/30'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-[#2b83ea]' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Method-Specific Test Inputs */}
            {method === 'upi' && (
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'gpay', name: 'Google Pay' },
                    { id: 'phonepe', name: 'PhonePe' },
                    { id: 'paytm', name: 'Paytm UPI' }
                  ].map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setUpiApp(app.id)}
                      className={`py-2 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        upiApp === app.id
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {app.name}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Test UPI ID (Instant Success)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-mono text-slate-800 focus:outline-none focus:border-[#2b83ea]"
                    required
                  />
                </div>
              </div>
            )}

            {method === 'card' && (
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2.5 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Test Card Number</label>
                  <input
                    type="text"
                    defaultValue="4111 1111 1111 1111"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-800"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Expiry</label>
                    <input
                      type="text"
                      defaultValue="12/28"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">CVV</label>
                    <input
                      type="password"
                      defaultValue="123"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-800"
                      required
                    />
                  </div>
                </div>
              </div>
            )}

            {method === 'netbanking' && (
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2">
                <label className="text-[11px] font-semibold text-slate-600 block">Select Sandbox Bank</label>
                <div className="grid grid-cols-2 gap-2">
                  {['HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank'].map((bank) => (
                    <button
                      key={bank}
                      type="button"
                      onClick={() => setSelectedBank(bank)}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        selectedBank === bank
                          ? 'border-[#2b83ea] bg-blue-50 text-[#072654]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {bank}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Pay & Back Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#2b83ea] hover:bg-[#1e6fd1] text-white font-bold text-sm shadow-md transition flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Pay ₹{amountRupees} Now</span>
              </button>
              <button
                type="button"
                onClick={() => onCancel(false)}
                className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 flex items-center justify-center space-x-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Plans</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
              <span className="flex items-center space-x-1">
                <Lock className="w-3 h-3" />
                <span>Secured by Razorpay Sandbox Simulator</span>
              </span>
              <span className="font-mono">{order.key_id}</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
