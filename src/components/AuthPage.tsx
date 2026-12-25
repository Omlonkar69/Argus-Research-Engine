import React, { useState } from "react";
import {
  Sparkles,
  Key,
  Mail,
  ShieldAlert,
  CheckCircle2,
  UserPlus,
  Lock,
  ShieldCheck,
  Smartphone,
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import {
  getSupabaseClient,
  mapSupabaseUser,
  type ArgusUser,
} from "../lib/supabase";

interface AuthPageProps {
  onAuthSuccess: (user: ArgusUser) => void;
}

export default function AuthPage({ onAuthSuccess }: AuthPageProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [step, setStep] = useState<"SIGN_IN" | "MFA_CHALLENGE">("SIGN_IN");
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");

  const finishAuthenticatedSession = async () => {
    const supabase = await getSupabaseClient();
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const totpFactor = factors?.totp?.find((f: any) => f.status === "verified");
      if (totpFactor) {
        setMfaFactorId(totpFactor.id);
        setStep("MFA_CHALLENGE");
        setError(null);
        setSuccess("Enter the 6-digit code from your authenticator app.");
        return;
      }
    }

    const { data: userRes } = await supabase.auth.getUser();
    const mapped = mapSupabaseUser(userRes.user ?? null);
    if (mapped) {
      onAuthSuccess(mapped);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("Please fill out all credentials.");
      return;
    }
    if (isSignUp && !fullName.trim()) {
      setError("Please provide your full name.");
      return;
    }
    if (password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const supabase = await getSupabaseClient();
      if (isSignUp) {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (signUpErr) throw signUpErr;

        if (data.session) {
          setSuccess("Account registered! Loading your workspace...");
          await finishAuthenticatedSession();
        } else if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setSuccess(null);
          setError(
            "An account with this email already exists. Switch to Sign In or click Forgot password? to set a password."
          );
          setIsSignUp(false);
        } else {
          setSuccess(
            "Check your email inbox (and spam folder) to confirm your account, then sign in here."
          );
          setIsSignUp(false);
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        await finishAuthenticatedSession();
      }
    } catch (err: any) {
      console.error("Email auth error:", err);
      setSuccess(null);
      setError(err?.message || "Authentication failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!email || !email.includes("@")) {
      setError("Enter your email address above first to receive a reset link.");
      return;
    }
    setIsLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = await getSupabaseClient();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: window.location.origin }
      );
      if (resetErr) throw resetErr;
      setSuccess("Password reset link sent. Check your email inbox.");
    } catch (err: any) {
      setSuccess(null);
      setError(err?.message || "Failed to send password reset email.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyMfaCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || verificationCode.length < 6) {
      setError("Please input the 6-digit authenticator code.");
      return;
    }
    setIsLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = await getSupabaseClient();
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: verificationCode,
      });
      if (verifyErr) throw verifyErr;

      const { data: userRes } = await supabase.auth.getUser();
      const mapped = mapSupabaseUser(userRes.user ?? null);
      if (mapped) onAuthSuccess(mapped);
    } catch (err: any) {
      console.error("MFA verification error:", err);
      setSuccess(null);
      setError(err?.message || "Invalid authenticator code.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetChallenge = async () => {
    const supabase = await getSupabaseClient();
    await supabase.auth.signOut();
    setStep("SIGN_IN");
    setMfaFactorId(null);
    setVerificationCode("");
    setError(null);
    setSuccess(null);
  };

  return (
    <div className="flex min-h-screen w-screen items-center justify-center bg-[#090B0F] text-gray-200 px-4 select-none relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-950/20 via-[#090B0F] to-[#050608] pointer-events-none" />
      <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent pointer-events-none" />

      <div className="w-full max-w-md bg-[#0D0F13] border border-[#2D3139] rounded-xl shadow-2xl overflow-hidden relative z-10 flex flex-col p-8 transition-transform duration-300">
        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col items-center text-center mt-2 mb-6">
          <div className="w-12 h-12 rounded-lg bg-cyan-950/40 border border-cyan-800/40 flex items-center justify-center mb-4 shadow-inner">
            <Sparkles className="w-6 h-6 text-[#38BDF8] animate-pulse" />
          </div>
          <h1 className="font-serif-editorial font-bold text-3xl text-white tracking-tight">
            Argus Research
          </h1>
          <p className="text-xs font-mono text-gray-400 mt-1 uppercase tracking-widest leading-relaxed">
            Cloud-Persisted Multi-Agent Engine
          </p>
        </div>

        {error && (
          <div className="p-3.5 mb-5 bg-red-950/30 border border-red-800/20 rounded text-xs font-sans text-red-300 leading-relaxed flex items-start gap-2.5 z-10">
            <ShieldAlert className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3.5 mb-5 bg-emerald-950/35 border border-emerald-800/20 rounded text-xs font-sans text-emerald-300 leading-relaxed flex items-start gap-2.5 z-10">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        {step === "SIGN_IN" ? (
          <>
            <form onSubmit={handleEmailAuth} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold">
                    Display Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="e.g. Jane Doe"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={isLoading}
                      id="auth-fullname-input"
                      className="w-full pl-9 pr-4 py-2.5 bg-[#16181D]/40 border border-[#2D3139] rounded text-[13px] text-white placeholder-gray-600 focus:outline-none focus:border-cyan-500/50 transition-all font-sans"
                    />
                    <UserPlus className="absolute left-3 top-3.5 w-3.5 h-3.5 text-gray-500" />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    placeholder="address@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isLoading}
                    id="auth-email-input"
                    className="w-full pl-9 pr-4 py-2.5 bg-[#16181D]/40 border border-[#2D3139] rounded text-[13px] text-white placeholder-gray-600 focus:outline-none focus:border-cyan-500/50 transition-all font-sans"
                  />
                  <Mail className="absolute left-3 top-3.5 w-3.5 h-3.5 text-gray-500" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold">
                    Password
                  </label>
                  {!isSignUp && (
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={isLoading}
                      className="text-[10px] font-mono text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isLoading}
                    id="auth-password-input"
                    className="w-full pl-9 pr-4 py-2.5 bg-[#16181D]/40 border border-[#2D3139] rounded text-[13px] text-white placeholder-gray-600 focus:outline-none focus:border-cyan-500/50 transition-all font-sans"
                  />
                  <Lock className="absolute left-3 top-3.5 w-3.5 h-3.5 text-gray-500" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                id="auth-submit-button"
                className="w-full mt-2 py-3 bg-cyan-600 hover:bg-cyan-500 text-black font-mono font-bold text-xs uppercase tracking-wider rounded transition-all cursor-pointer shadow-lg shadow-cyan-500/10 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-black" />
                ) : isSignUp ? (
                  <UserPlus className="w-4 h-4 fill-black text-black" />
                ) : (
                  <Key className="w-4 h-4 fill-black text-black" />
                )}
                {isSignUp ? "CREATE NEW WORKSPACE" : "SIGN IN TO WORKSPACE"}
              </button>
            </form>

            <div className="text-center mt-6">
              <button
                onClick={() => {
                  setIsSignUp(!isSignUp);
                  setError(null);
                  setSuccess(null);
                }}
                disabled={isLoading}
                id="auth-toggle-button"
                className="text-[10px] font-mono text-[#38BDF8] hover:underline uppercase tracking-wider cursor-pointer"
              >
                {isSignUp
                  ? "Already registered? Sign In"
                  : "Need workspace account? Sign Up"}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2 border-b border-[#2D3139] pb-4 mb-3">
              <div className="flex items-center gap-2 text-cyan-400">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider">
                  2-STEP VERIFICATION
                </h2>
              </div>
              <p className="text-xs text-gray-400 leading-relaxed font-sans mt-1">
                Enter the 6-digit code generated by your authenticator app.
              </p>
              <div className="flex items-center gap-2 mt-2 bg-[#16181D] border border-[#2D3139] px-3 py-2 rounded text-xs font-mono text-gray-300">
                <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                <span>TOTP Authenticator Factor</span>
              </div>
            </div>

            <form onSubmit={handleVerifyMfaCode} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 block font-bold">
                  6-Digit Code
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="000000"
                  value={verificationCode}
                  onChange={(e) =>
                    setVerificationCode(e.target.value.replace(/[^0-9]/g, ""))
                  }
                  disabled={isLoading}
                  autoFocus
                  className="w-full text-center py-2.5 bg-[#16181D] border border-[#2D3139] rounded text-lg font-mono tracking-widest text-[#38BDF8] focus:outline-none focus:border-cyan-500/50 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || verificationCode.length < 6}
                className="w-full py-3 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:bg-[#16181D] disabled:opacity-40 text-black font-mono font-bold text-xs uppercase tracking-wider rounded transition-all cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
              >
                {isLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-black" />
                ) : (
                  <Key className="w-4 h-4" />
                )}
                VERIFY & CONTINUE
              </button>
            </form>

            <div className="pt-3 border-t border-[#2D3139]/50 flex items-center justify-center">
              <button
                type="button"
                onClick={handleResetChallenge}
                className="text-xs font-mono text-gray-500 hover:text-white flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Cancel and return
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
