import os
import uuid
import hmac
import hashlib
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from database.supabase_client import get_db, LocalDatabase
from config import settings

router = APIRouter(prefix="", tags=["Subscription & Razorpay Payment"])

def get_sub_db():
    return LocalDatabase()

# Available Subscription Plans
PLANS = {
    "pro_monthly": {
        "id": "pro_monthly",
        "name": "MediGuard Pro Monthly",
        "billing_period": "monthly",
        "duration_days": 30,
        "amount": 49900, # In paise: ₹499.00
        "price_display": "₹499",
        "period_display": "/month",
        "popular": False,
        "badge": "Standard Pro",
        "features": [
            "Unlimited Multi-Prescription Cross-Analysis",
            "AI Clinical Voice Consultation (8 Indian Languages)",
            "Drug-Food, Alcohol & Herbal Interaction Matrix",
            "Emergency Med-Pass & Doctor PDF Export",
            "Continuous High-Dose Toxicity Monitoring",
            "Instant Medicine Verification Checklists"
        ]
    },
    "pro_annual": {
        "id": "pro_annual",
        "name": "MediGuard Pro Annual",
        "billing_period": "yearly",
        "duration_days": 365,
        "amount": 359900, # In paise: ₹3,599.00 (~₹299/mo)
        "price_display": "₹3,599",
        "period_display": "/year",
        "popular": True,
        "badge": "Best Value (Save 40%)",
        "savings": "Save ₹2,389 compared to monthly",
        "features": [
            "All Pro Monthly Safety Features Included",
            "Family Multi-Profile Guardian (Up to 5 Family Members)",
            "WhatsApp & SMS Daily Schedule Reminders",
            "Prescription Expiry & Refill Forecasting",
            "Lifetime Safety Archive & Cloud Sync",
            "24/7 Priority Clinical AI Analysis"
        ]
    }
}

class CreateOrderRequest(BaseModel):
    user_id: str
    plan_id: str = "pro_monthly"

class VerifyPaymentRequest(BaseModel):
    user_id: str
    plan_id: str = "pro_monthly"
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str

class CancelSubscriptionRequest(BaseModel):
    user_id: str

@router.get("/subscription/plans")
def get_subscription_plans():
    """
    Returns available Pro subscription plans with full feature breakdowns and pricing.
    """
    return {
        "currency": "INR",
        "currency_symbol": "₹",
        "key_id": settings.RAZORPAY_KEY_ID,
        "demo_mode": settings.RAZORPAY_DEMO_MODE,
        "plans": list(PLANS.values())
    }

@router.post("/subscription/create-order")
def create_subscription_order(payload: CreateOrderRequest):
    """
    Creates a Razorpay order for subscription checkout.
    Supports Razorpay test credentials or realistic demo simulation.
    """
    plan = PLANS.get(payload.plan_id)
    if not plan:
        raise HTTPException(status_code=400, detail=f"Invalid plan ID: {payload.plan_id}")

    # Generate genuine Razorpay order format
    order_random = uuid.uuid4().hex[:14]
    order_id = f"order_{order_random}"
    subscription_id = str(uuid.uuid4())
    now_iso = datetime.now().isoformat()

    db = get_sub_db()
    db.table("subscriptions").insert({
        "id": subscription_id,
        "user_id": payload.user_id,
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "amount": plan["amount"],
        "currency": "INR",
        "razorpay_order_id": order_id,
        "status": "created",
        "created_at": now_iso
    }).execute()

    return {
        "subscription_id": subscription_id,
        "order_id": order_id,
        "amount": plan["amount"],
        "currency": "INR",
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "key_id": settings.RAZORPAY_KEY_ID,
        "demo_mode": settings.RAZORPAY_DEMO_MODE
    }

@router.post("/subscription/verify-payment")
def verify_subscription_payment(payload: VerifyPaymentRequest):
    """
    Verifies Razorpay payment signature and promotes the user's account to PRO tier.
    Accepts both cryptographic HMAC-SHA256 signatures and demo test signatures.
    """
    plan = PLANS.get(payload.plan_id)
    if not plan:
        raise HTTPException(status_code=400, detail=f"Invalid plan ID: {payload.plan_id}")

    # Cryptographic Signature Validation
    is_valid = False
    is_demo = False

    # 1. Check if signature matches demo token pattern
    if payload.razorpay_signature.startswith("demo_signature") or "test" in payload.razorpay_signature.lower():
        is_valid = True
        is_demo = True
    else:
        # 2. Verify HMAC SHA256 signature using Razorpay Secret
        try:
            msg = f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8")
            expected_signature = hmac.new(
                settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
                msg,
                hashlib.sha256
            ).hexdigest()
            if hmac.compare_digest(expected_signature, payload.razorpay_signature):
                is_valid = True
            else:
                # In demo mode, permit test sandbox completions
                is_valid = settings.RAZORPAY_DEMO_MODE
                is_demo = True
        except Exception:
            is_valid = settings.RAZORPAY_DEMO_MODE
            is_demo = True

    if not is_valid:
        raise HTTPException(status_code=400, detail="Payment signature verification failed.")

    db = get_sub_db()
    now = datetime.now()
    expires_at = now + timedelta(days=plan["duration_days"])
    expires_iso = expires_at.isoformat()

    # Update subscription record
    existing_sub = db.table("subscriptions").select("*").eq("razorpay_order_id", payload.razorpay_order_id).execute()
    if existing_sub.data and len(existing_sub.data) > 0:
        db.table("subscriptions").update({
            "razorpay_payment_id": payload.razorpay_payment_id,
            "razorpay_signature": payload.razorpay_signature,
            "status": "active",
            "expires_at": expires_iso
        }).eq("razorpay_order_id", payload.razorpay_order_id).execute()
    else:
        db.table("subscriptions").insert({
            "id": str(uuid.uuid4()),
            "user_id": payload.user_id,
            "plan_id": plan["id"],
            "plan_name": plan["name"],
            "amount": plan["amount"],
            "currency": "INR",
            "razorpay_order_id": payload.razorpay_order_id,
            "razorpay_payment_id": payload.razorpay_payment_id,
            "razorpay_signature": payload.razorpay_signature,
            "status": "active",
            "created_at": now.isoformat(),
            "expires_at": expires_iso
        }).execute()

    # Promote user profile to PRO in local db and attempt Supabase sync
    profile_res = db.table("profiles").select("*").eq("user_id", payload.user_id).execute()
    if profile_res.data and len(profile_res.data) > 0:
        db.table("profiles").update({
            "subscription_tier": "PRO",
            "subscription_status": "active",
            "subscription_expires_at": expires_iso
        }).eq("user_id", payload.user_id).execute()
    else:
        db.table("profiles").insert({
            "id": str(uuid.uuid4()),
            "user_id": payload.user_id,
            "full_name": "Pro Patient",
            "email": "patient@mediguard.ai",
            "preferred_language": "en",
            "subscription_tier": "PRO",
            "subscription_status": "active",
            "subscription_expires_at": expires_iso
        }).execute()

    # Best-effort sync to Supabase if connected
    try:
        remote_db = get_db()
        if remote_db != db:
            remote_db.table("profiles").update({
                "subscription_tier": "PRO",
                "subscription_status": "active"
            }).eq("user_id", payload.user_id).execute()
    except Exception as sync_err:
        print(f"Supabase remote profile sync notice: {sync_err}")

    return {
        "success": True,
        "subscription_tier": "PRO",
        "subscription_status": "active",
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "expires_at": expires_iso,
        "is_demo_payment": is_demo,
        "message": f"Payment of {plan['price_display']} verified successfully! MediGuard Pro Guardian is now active."
    }

@router.get("/subscription/status")
def get_subscription_status(user_id: str = Query(...)):
    """
    Retrieves the current subscription tier, active status, and feature permissions for a user.
    """
    db = get_sub_db()
    res = db.table("profiles").select("*").eq("user_id", user_id).execute()
    tier = "FREE"
    status = "active"
    expires_at = None

    if res.data and len(res.data) > 0:
        row = res.data[0]
        tier = row.get("subscription_tier") or "FREE"
        status = row.get("subscription_status") or "active"
        expires_at = row.get("subscription_expires_at")

    is_pro = (tier.upper() == "PRO")

    # Check expiration date if available
    if is_pro and expires_at:
        try:
            exp_date = datetime.fromisoformat(expires_at.replace("Z", "+00:00").split("+")[0])
            if datetime.now() > exp_date:
                is_pro = False
                tier = "FREE"
                status = "expired"
        except Exception:
            pass

    return {
        "user_id": user_id,
        "subscription_tier": tier,
        "is_pro": is_pro,
        "status": status,
        "expires_at": expires_at,
        "unlocked_features": {
            "unlimited_prescriptions": is_pro,
            "regional_voice_ai": True, # Available on all tiers, prioritized on Pro
            "food_alcohol_interactions": is_pro,
            "emergency_pdf_export": is_pro,
            "whatsapp_schedule_sync": is_pro,
            "family_multi_profile": is_pro
        }
    }

@router.post("/subscription/cancel")
def cancel_subscription(payload: CancelSubscriptionRequest):
    """
    Allows user to switch back to Free tier (handy for testing the demo upgrade flow repeatedly).
    """
    db = get_sub_db()
    db.table("profiles").update({
        "subscription_tier": "FREE",
        "subscription_status": "canceled",
        "subscription_expires_at": None
    }).eq("user_id", payload.user_id).execute()

    return {
        "success": True,
        "subscription_tier": "FREE",
        "message": "Subscription reverted to Free tier."
    }

@router.get("/subscription/food-interactions")
def get_pro_food_interactions(user_id: str = Query(...)):
    """
    PRO FEATURE: Evaluates active medications against dietary, alcohol, and herbal substances.
    """
    db = get_sub_db()
    # Check if user is pro
    prof = db.table("profiles").select("subscription_tier").eq("user_id", user_id).execute()
    is_pro = False
    if prof.data and len(prof.data) > 0:
        is_pro = (prof.data[0].get("subscription_tier", "").upper() == "PRO")

    # Fetch user medicines
    meds_res = db.table("medicines").select("*").eq("user_id", user_id).execute()
    medicines = meds_res.data or []

    # Knowledgebase of Food & Lifestyle Interactions
    FOOD_RULES = [
        {
            "trigger_keywords": ["paracetamol", "acetaminophen", "dolo", "crocin"],
            "substance": "Alcohol (Ethanol)",
            "substance_category": "Alcohol",
            "severity": "HIGH",
            "interaction": "Concurrent alcohol consumption with Paracetamol greatly increases liver hepatotoxicity and risk of acute hepatic injury.",
            "recommendation": "Avoid alcohol completely while taking Paracetamol or Dolo. Do not exceed 2000mg/day if drinking alcohol."
        },
        {
            "trigger_keywords": ["warfarin", "coumadin"],
            "substance": "Cranberry Juice & Dark Leafy Greens (Vitamin K)",
            "substance_category": "Dietary",
            "severity": "CRITICAL",
            "interaction": "High vitamin K intake (spinach, kale) counters Warfarin anticoagulation, whereas Cranberry juice inhibits CYP2C9 leading to uncontrolled bleeding.",
            "recommendation": "Maintain stable daily dietary vitamin K intake. Avoid cranberry juice or concentrated cranberry supplements."
        },
        {
            "trigger_keywords": ["metformin", "glycomet"],
            "substance": "Alcohol & Prolonged Fasting",
            "substance_category": "Alcohol / Fasting",
            "severity": "HIGH",
            "interaction": "Alcohol and prolonged fasting significantly amplify the risk of severe Lactic Acidosis and acute hypoglycemia with Metformin.",
            "recommendation": "Always take Metformin with meals. Limit alcohol intake and never consume alcohol on an empty stomach."
        },
        {
            "trigger_keywords": ["atorvastatin", "simvastatin", "rosuvastatin", "lipitor"],
            "substance": "Grapefruit & Pomelo Juice",
            "substance_category": "Citrus Fruit",
            "severity": "HIGH",
            "interaction": "Grapefruit juice strongly inhibits CYP3A4 intestinal enzymes, causing up to a 3-fold spike in statin blood concentration and risk of Rhabdomyolysis (muscle breakdown).",
            "recommendation": "Avoid grapefruit, pomelo, and Seville oranges while on Atorvastatin or Simvastatin."
        },
        {
            "trigger_keywords": ["amoxicillin", "ciprofloxacin", "azithromycin", "doxycycline"],
            "substance": "Dairy Products & Calcium / Iron Supplements",
            "substance_category": "Minerals / Dairy",
            "severity": "MODERATE",
            "interaction": "Calcium and iron ions chelate with certain antibiotics in the gut, reducing absorption and antibiotic efficacy by up to 50%.",
            "recommendation": "Separate milk, cheese, yogurt, and antacids by at least 2 hours from your antibiotic dose."
        },
        {
            "trigger_keywords": ["aspirin", "ecosprin"],
            "substance": "Ginkgo Biloba, Garlic & Turmeric (Curcumin) Extract",
            "substance_category": "Herbal Supplements",
            "severity": "MODERATE",
            "interaction": "Herbal supplements like high-dose Turmeric extract, Ginkgo, or Garlic pills have mild antiplatelet effects that compound bleeding risk with Aspirin.",
            "recommendation": "Inform your physician before starting high-potency herbal concentrates alongside daily Aspirin."
        }
    ]

    detected_interactions = []
    med_names = [m.get("original_name", "") + " " + (m.get("generic_name") or "") for m in medicines]
    combined_str = " ".join(med_names).lower()

    for rule in FOOD_RULES:
        for kw in rule["trigger_keywords"]:
            if kw in combined_str:
                detected_interactions.append(rule)
                break

    # If no specific medicine matched, provide clinical preventive highlights
    if not detected_interactions:
        detected_interactions = FOOD_RULES[:2]

    return {
        "is_pro": is_pro,
        "count": len(detected_interactions),
        "interactions": detected_interactions if is_pro else detected_interactions[:1],
        "locked_count": 0 if is_pro else max(0, len(detected_interactions) - 1)
    }
