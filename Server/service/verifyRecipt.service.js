import oditClient from "./oditClient.service.js";

// Odit answers the same way for a wrong link and for Telebirr being slow, so
// the buyer must not be told that their link is certainly wrong.
const NOT_CHECKED =
  "We could not check this receipt. Telebirr may be slow. Wait a minute and try again. If it keeps failing, check the link.";
const TOO_SLOW =
  "Telebirr is taking too long to answer. Your link may be fine. Wait a minute and try again.";
const TIMED_OUT = new Set(["ECONNABORTED", "ETIMEDOUT"]);

const verifyReceipt = async (receiptUrl, { http = oditClient } = {}) => {
  try {
    const response = await http.post("/verify", { url: receiptUrl });
    return response.data;
  } catch (err) {
    if (TIMED_OUT.has(err.code) || err.response?.status === 504) {
      return { error: TOO_SLOW };
    }
    if (err.response?.status === 502 || err.response?.data?.ok === false) {
      return { error: NOT_CHECKED };
    }
    throw err;
  }
};
export default verifyReceipt;
