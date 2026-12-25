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

function formatAuthError(err: any): string {
  const raw = String(err?.message || "");
  const code = String(err?.code || "");
  if (
    code === "over_email_send_rate_limit" ||
    raw.toLowerCase().includes("email rate limit exceeded")
  ) {
    return "Email sending limit reached (Supabase's default mailer allows only ~2 emails/hour). Wait a bit, or disable \"Confirm email\" in Supabase Dashboard → Authentication → Email (or configure custom SMTP) for instant sign-ups.";
  }
  return raw || "Authentication failed. Please try again.";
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
        } else if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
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
      setError(formatAuthError(err));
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
      setError(formatAuthError(err));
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
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#090B0F] text-gray-200 safe-px safe-pt safe-pb relative overflow-y-auto">
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-950/25 via-[#090B0F] to-[#050608] pointer-events-none" />
      <div className="fixed top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-500/25 to-transparent pointer-events-none" />

      <div className="w-full max-w-md bg-[#0D0F13]/95 backdrop-blur border border-[#2D3139] rounded-2xl shadow-2xl relative z-10 flex flex-col p-6 sm:p-8 my-6">
        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-cyan-950/40 border border-cyan-800/40 flex items-center justify-center mb-4 shadow-inner">
            <Sparkles className="w-6 h-6 text-[#38BDF8]" aria-hidden="true" />
          </div>
          <h1 className="font-serif-editorial font-bold text-[clamp(1.75rem,1.4rem+1.4vw,2.15rem)] text-white tracking-tight">
            Argus Research
          </h1>
          <p className="text-[11px] font-mono text-gray-400 mt-1 uppercase tracking-widest">
            Multi-Agent Research Engine
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 mb-5 bg-red-950/35 border border-red-800/35 rounded-lg text-xs font-sans text-red-200 leading-relaxed flex items-start gap-2.5"
          >
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="p-3.5 mb-5 bg-emerald-950/35 border border-emerald-800/30 rounded-lg text-xs font-sans text-emerald-200 leading-relaxed flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        {step === "SIGN_IN" ? (
          <>
            <form onSubmit={handleEmailAuth} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-fullname-input"
                    className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold"
                  >
                    Display Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      autoComplete="name"
                      placeholder="e.g. Jane Doe"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={isLoading}
                      id="auth-fullname-input"
                      className="w-full h-11 pl-10 pr-4 bg-[#16181D]/60 border border-[#2D3139] rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38BDF8]/70 transition-colors font-sans"
                    />
                    <UserPlus className="absolute left-3.5 top-3.5 w-4 h-4 text-gray-500 pointer-events-none" aria-hidden="true" />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email-input"
                  className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold"
                >
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isLoading}
                    id="auth-email-input"
                    className="w-full h-11 pl-10 pr-4 bg-[#16181D]/60 border border-[#2D3139] rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38BDF8]/70 transition-colors font-sans"
                  />
                  <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-gray-500 pointer-events-none" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password-input"
                    className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block font-bold"
                  >
                    Password
                  </label>
                  {!isSignUp && (
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={isLoading}
                      className="text-[11px] font-mono text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="password"
                    autoComplete={isSignUp ? "new-password" : "current-password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isLoading}
                    id="auth-password-input"
                    className="w-full h-11 pl-10 pr-4 bg-[#16181D]/60 border border-[#2D3139] rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38BDF8]/70 transition-colors font-sans"
                  />
                  <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-gray-500 pointer-events-none" aria-hidden="true" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                id="auth-submit-button"
                className="w-full min-h-[44px] mt-2 py-3 bg-[#38BDF8] hover:bg-[#58cbfd] text-black font-mono font-bold text-xs uppercase tracking-wider rounded-lg transition-colors cursor-pointer shadow-lg shadow-cyan-500/15 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-black" aria-hidden="true" />
                ) : isSignUp ? (
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Key className="w-4 h-4" aria-hidden="true" />
                )}
                {isSignUp ? "Create Workspace" : "Sign In"}
              </button>
            </form>

            <div className="text-center mt-5 pt-5 border-t border-[#2D3139]/60">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(!isSignUp);
                  setError(null);
                  setSuccess(null);
                }}
                disabled={isLoading}
                id="auth-toggle-button"
                className="text-xs font-mono text-[#38BDF8] hover:underline tracking-wide cursor-pointer py-1"
              >
                {isSignUp
                  ? "Already have an account? Sign In"
                  : "New here? Create an account"}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2 border-b border-[#2D3139] pb-4">
              <div className="flex items-center gap-2 text-cyan-400">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider">
                  2-Step Verification
                </h2>
              </div>
              <p className="text-xs text-gray-400 leading-relaxed">
                Enter the 6-digit code generated by your authenticator app.
              </p>
              <div className="flex items-center gap-2 mt-2 bg-[#16181D] border border-[#2D3139] px-3 py-2 rounded-lg text-xs font-mono text-gray-300">
                <Smartphone className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>TOTP Authenticator Factor</span>
              </div>
            </div>

            <form onSubmit={handleVerifyMfaCode} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mfa-code-input"
                  className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 block font-bold"
                >
                  6-Digit Code
                </label>
                <input
                  id="mfa-code-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={verificationCode}
                  onChange={(e) =>
                    setVerificationCode(e.target.value.replace(/[^0-9]/g, ""))
                  }
                  disabled={isLoading}
                  autoFocus
                  className="w-full h-12 text-center bg-[#16181D] border border-[#2D3139] rounded-lg text-lg font-mono tracking-widest text-[#38BDF8] focus:outline-none focus:border-[#38BDF8]/70 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || verificationCode.length < 6}
                className="w-full min-h-[44px] py-3 bg-[#38BDF8] hover:bg-[#58cbfd] disabled:bg-[#16181D] disabled:text-gray-500 text-black font-mono font-bold text-xs uppercase tracking-wider rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Key className="w-4 h-4" aria-hidden="true" />
                )}
                Verify & Continue
              </button>
            </form>

            <div className="pt-3 border-t border-[#2D3139]/50 flex items-center justify-center">
              <button
                type="button"
                onClick={handleResetChallenge}
                className="text-xs font-mono text-gray-400 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Cancel and return
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
