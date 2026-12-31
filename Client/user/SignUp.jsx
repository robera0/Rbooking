import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Building2,
} from "lucide-react";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";
import { filledIn } from "@/lib/filledIn";
import { tx } from "@/i18n";
import { useService } from "@/Context/ServiceContext";
import { getFriendlyErrorMessage } from "@/lib/errorMessages";
import api from "../src/Context/api/api.config";

// Staggered entrance for the "how would you like to use Paysso?" cards.
const enter = (delay = 0) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] },
});

// The three sign-up paths as a set of tilted, colourful cards.
const ROLE_CARDS = [
  {
    id: "user",
    icon: User,
    title: "As a User",
    description:
      "Find events and buy tickets.",
    action: "Start exploring",
    card: "bg-[#FFC43D] text-[#1B1B1B]",
    chip: "bg-[#1B1B1B] text-[#FFC43D]",
    muted: "text-[#1B1B1B]/65",
    button: "bg-[#1B1B1B] text-[#FFC43D]",
    rotate: -2,
  },
  {
    id: "organizer",
    icon: ShieldCheck,
    title: "As an Organizer",
    description:
      "Create events, sell tickets and scan them at the door.",
    action: "Create events",
    card: "bg-[#4A0E3F] text-[#FFF4E6]",
    chip: "bg-[#FFC43D] text-[#4A0E3F]",
    muted: "text-[#FFF4E6]/65",
    button: "bg-[#FFC43D] text-[#4A0E3F]",
    rotate: 1,
  },
  {
    id: "club",
    icon: Building2,
    title: "As Club Owner",
    description:
      "Manage your tables, bookings and guest lists.",
    action: "Manage club",
    card: "bg-[#FF4B21] text-white",
    chip: "bg-[#FFC43D] text-[#FF4B21]",
    muted: "text-white/75",
    button: "bg-[#4A0E3F] text-white",
    rotate: -1,
  },
];

const enterCard = (delay, rotate) => ({
  initial: { opacity: 0, y: 26, rotate },
  animate: { opacity: 1, y: 0, rotate },
  exit: { opacity: 0, y: -10, rotate },
  transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] },
});

// Same field treatment as the login screen, so the two flows feel identical.
const signupFieldStyle = {
  background: "rgba(10,11,13,0.85)",
  border: "1px solid rgba(255,255,255,0.16)",
  backdropFilter: "blur(12px)",
  caretColor: "#FF7A00",
};
const focusField = (e) =>
  (e.target.style.borderColor = "rgba(255,122,0,0.5)");
const blurField = (e) =>
  (e.target.style.borderColor = "rgba(255,255,255,0.16)");
const fieldLabelClass =
  "text-[10px] font-black uppercase tracking-[0.2em] ml-0.5";
const fieldLabelStyle = { color: "#F0D6B8" };

const SignUp = () => {
  const navigate = useNavigate();
  // Where the person was before signing up, for the login page.
  const { state } = useLocation();
  const { API_URL } = useService();
  const [roleSelection, setRoleSelection] = useState(null); // null, 'user', or 'admin'

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [formData, setFormData] = useState({
    fullname: "",
    email: "",
    password: "",
    confirmPassword: "",
    rememberMe: false,
  });

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleAdminSelect = () => {
    navigate("/admin/register");
  };

  const handleClubSelect = () => {
    navigate("/club/register");
  };

  const handleRole = (role) => {
    if (role === "user") setRoleSelection("user");
    else if (role === "organizer") handleAdminSelect();
    else handleClubSelect();
  };

  const registerUserMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post(`/api/auth/signup/user`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success(tx("Account created successfully!"));
      setFormData({
        fullname: "",
        email: "",
        password: "",
        confirmPassword: "",
        rememberMe: false,
      });
      setTimeout(() => navigate("/login", { state }), 1500);
    },
    onError: (error) => {
      toast.error(getFriendlyErrorMessage(error));
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    // Includes what the phone filled in by itself.
    const details = filledIn(e.currentTarget, formData);
    setFormData(details);

    if (!details.fullname || !details.email || !details.password) {
      return toast.error(tx("Please fill in all required fields"));
    }

    if (details.password !== details.confirmPassword) {
      return toast.error(tx("Passwords do not match"));
    }

    if (details.password.length < 8) {
      return toast.error(tx("Password must be at least 8 characters"));
    }

    registerUserMutation.mutate({
      fullname: details.fullname,
      email: details.email,
      password: details.password,
      rememberMe: details.rememberMe,
    });
  };

  return (
    <AnimatePresence mode="wait">
      {/* ── ROLE CHOOSER ── */}
      {!roleSelection ? (
        <motion.div
          key="roles"
          className="flex w-full flex-col items-center px-6 pt-6"
          {...enter(0.05)}
        >
          <motion.div
            className="flex w-full flex-col items-center justify-center text-white"
            {...enter(0.12)}
          >
            <h1 className="mb-2 text-2xl font-semibold">{tx("Join Paysso")}</h1>
            <p className="text-center text-sm text-[#B5B5B5]">
              {tx("How will you use Paysso?")}
            </p>
          </motion.div>

          <div className="mt-8 flex w-full max-w-[900px] flex-col items-center gap-4 sm:flex-row sm:items-stretch sm:justify-center sm:gap-5">
            {ROLE_CARDS.map((role, cardIndex) => {
              const Icon = role.icon;
              return (
                <motion.button
                  key={role.id}
                  type="button"
                  data-track={`signup-role-${role.id}`}
                  onClick={() => handleRole(role.id)}
                  whileHover={{
                    y: -10,
                    rotate: 0,
                    transition: { duration: 0.25, delay: 0 },
                  }}
                  whileTap={{
                    scale: 0.98,
                    transition: { duration: 0.1, delay: 0 },
                  }}
                  {...enterCard(0.2 + cardIndex * 0.1, role.rotate)}
                  className={`flex w-full sm:min-h-[320px] max-w-[320px] flex-col rounded-[1.5rem] p-4 sm:rounded-[1.75rem] text-left shadow-[0_25px_50px_-25px_rgba(0,0,0,0.9)] lg:w-[170px] xl:w-[230px] ${role.card}`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${role.chip}`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={2.4} />
                  </span>

                  <h2 className="mt-3 sm:mt-10 font-serif text-[22px] leading-[1.1]">
                    {tx(role.title)}
                  </h2>
                  <p className={`mb-3 mt-1.5 sm:mb-4 sm:mt-3 text-[12px] leading-relaxed ${role.muted}`}>
                    {tx(role.description)}
                  </p>

                  <span
                    className={`mt-auto inline-flex w-fit items-center gap-2 sm:gap-1.5 whitespace-nowrap rounded-full px-4 sm:px-3 py-2 text-[11px] font-bold ${role.button}`}
                  >
                    {tx(role.action)}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </motion.button>
              );
            })}
          </div>

          <motion.div className="mt-8" {...enter(0.5)}>
            <p className="text-[#808080] text-sm">
              {tx("Already have an account?")}{" "}
              <button
                onClick={() => navigate("/login", { state })}
                className="text-[#FF8D28] font-semibold cursor-pointer hover:underline"
              >
                {tx("Login")}
              </button>
            </p>
          </motion.div>
        </motion.div>
      ) : (
        /* ── USER REGISTRATION FORM ── */
        <motion.div
          key="user-form"
          className="mx-auto w-full max-w-[440px]"
          {...enter(0.05)}
        >
          <div className="text-white w-full h-[98px] flex flex-col items-center justify-center pt-8 relative">
            <button
              onClick={() => setRoleSelection(null)}
              className="absolute left-6 top-8 text-gray-400 hover:text-white transition-colors"
              title={tx("Back to selection")}
              aria-label={tx("Back to selection")}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl font-semibold">{tx("User Sign Up")}</h1>
            <p className="text-[#808080] mt-1 text-sm">
              {tx("Already have an account ?")}{" "}
              <span>
                <button
                  onClick={() => navigate("/login", { state })}
                  className="text-[#FF8D28] font-semibold cursor-pointer"
                >
                  {tx("Login")}
                </button>
              </span>
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex w-full flex-col gap-4 rounded-[1.75rem] border border-white/[0.09] p-5 sm:p-6"
            style={{
              background: "rgba(12,13,15,0.78)",
              backdropFilter: "blur(24px)",
              boxShadow: "0 20px 50px -30px rgba(0,0,0,0.9)",
            }}
          >
            {/* full name */}
            <div className="flex flex-col gap-2">
              <label htmlFor="signup-fullname" className={fieldLabelClass} style={fieldLabelStyle}>
                {tx("Full name")}
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2">
                  <User className="h-5 w-5 text-white/60" />
                </span>
                <input
                  id="signup-fullname"
                  name="fullname"
                  value={formData.fullname}
                  onChange={handleChange}
                  placeholder={tx("Enter your full name")}
                  type="text"
                  required
                  className="h-12 w-full pl-12 pr-4 rounded-xl text-sm font-medium text-white outline-none transition-all placeholder:text-white/50"
                  style={signupFieldStyle}
                  onFocus={focusField}
                  onBlur={blurField}
                />
              </div>
            </div>

            {/* email */}
            <div className="flex flex-col gap-2">
              <label htmlFor="signup-email" className={fieldLabelClass} style={fieldLabelStyle}>
                {tx("Email")}
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2">
                  <Mail className="h-5 w-5 text-white/60" />
                </span>
                <input
                  id="signup-email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder={tx("Enter your email")}
                  type="email"
                  required
                  className="h-12 w-full pl-12 pr-4 rounded-xl text-sm font-medium text-white outline-none transition-all placeholder:text-white/50"
                  style={signupFieldStyle}
                  onFocus={focusField}
                  onBlur={blurField}
                />
              </div>
            </div>

            {/* password */}
            <div className="flex flex-col gap-2">
              <label htmlFor="signup-password" className={fieldLabelClass} style={fieldLabelStyle}>
                {tx("Password")}
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2">
                  <Lock className="h-5 w-5 text-white/60" />
                </span>
                <input
                  id="signup-password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={tx("Enter your password")}
                  type={showPassword ? "text" : "password"}
                  required
                  className="h-12 w-full pl-12 pr-14 rounded-xl text-sm font-medium text-white outline-none transition-all placeholder:text-white/50"
                  style={signupFieldStyle}
                  onFocus={focusField}
                  onBlur={blurField}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? tx("Hide password") : tx("Show password")}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                >
                  {showPassword ? (
                    <Eye className="h-4 w-4" />
                  ) : (
                    <EyeOff className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* confirm password */}
            <div className="flex flex-col gap-2">
              <label htmlFor="signup-confirm" className={fieldLabelClass} style={fieldLabelStyle}>
                {tx("Confirm password")}
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2">
                  <Lock className="h-5 w-5 text-white/60" />
                </span>
                <input
                  id="signup-confirm"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder={tx("Confirm your password")}
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  className="h-12 w-full pl-12 pr-14 rounded-xl text-sm font-medium text-white outline-none transition-all placeholder:text-white/50"
                  style={signupFieldStyle}
                  onFocus={focusField}
                  onBlur={blurField}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? tx("Hide password") : tx("Show password")}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                >
                  {showConfirmPassword ? (
                    <Eye className="h-4 w-4" />
                  ) : (
                    <EyeOff className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {formData.confirmPassword &&
              formData.password !== formData.confirmPassword && (
                <p className="-mt-2 text-xs text-red-400">
                  {tx("Passwords do not match")}
                </p>
              )}

            {/* remember me */}
            <label className="flex cursor-pointer items-center gap-2.5 px-0.5">
              <input
                type="checkbox"
                name="rememberMe"
                checked={formData.rememberMe}
                onChange={handleChange}
                className="h-4 w-4 rounded"
                style={{ accentColor: "#FF7A00" }}
              />
              <span className="text-[11px] font-semibold" style={{ color: "#D8C3AE" }}>
                {tx("Remember me")}
              </span>
            </label>

            {/* submit */}
            <button
              type="submit"
              data-track="sign-up"
              disabled={registerUserMutation.isPending}
              className="flex w-full items-center justify-center gap-3 py-4 rounded-2xl font-black text-base transition-all active:scale-[0.97] disabled:opacity-50"
              style={{
                background: "#FF7A00",
                color: "#000",
              }}
            >
              {registerUserMutation.isPending ? (
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
              ) : (
                <>
                  {tx("Sign Up")}
                  <ArrowRight size={18} strokeWidth={3} />
                </>
              )}
            </button>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SignUp;
