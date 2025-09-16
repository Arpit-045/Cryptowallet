// wallet.js
// Advanced Crypto Wallet Dashboard (React + Tailwind + Babel, browser-only)
// External libs (loaded from index.html): qrcode, jsQR
// Runtime: React & ReactDOM from CDN, Babel for JSX

(function () {
  const { useState, useEffect, useMemo, useRef } = React;

  // Utilities
  function uid(prefix = "") {
    return prefix + Math.random().toString(36).slice(2, 9);
  }
  function nowISO() {
    return new Date().toISOString();
  }

  // LocalStorage helpers
  const LS = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v ? JSON.parse(v) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, val) {
      localStorage.setItem(key, JSON.stringify(val));
    },
  };

  // Default data
  const DEFAULT_BALANCES = { btc: 0.345, eth: 2.13, usdt: 1200 };
  const DEFAULT_TXS = [];

  // CoinGecko API helper
  async function fetchPrices(ids = ["bitcoin", "ethereum", "tether"], vs = "usd") {
    try {
      const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=${vs}&include_24hr_change=true`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Price fetch failed");
      const data = await res.json();
      return {
        bitcoin: data.bitcoin,
        ethereum: data.ethereum,
        tether: data.tether,
      };
    } catch (e) {
      // return null on error
      return null;
    }
  }

  // QR generate helper (uses qrcode library loaded in index.html)
  async function generateQRDataURL(text, size = 256) {
    if (window.QRCode && window.QRCode.toDataURL) {
      return await window.QRCode.toDataURL(text, { width: size });
    }
    // fallback: return empty
    return "";
  }

  function CryptoWallet() {
    // --- state (persistent where appropriate) ---
    const [balances, setBalances] = useState(() => LS.get("cw-balances", DEFAULT_BALANCES));
    const [txs, setTxs] = useState(() => LS.get("cw-txs", DEFAULT_TXS));
    const [selected, setSelected] = useState(() => LS.get("cw-selected", "btc"));
    const [dark, setDark] = useState(() => LS.get("cw-dark", false));
    const [pin, setPin] = useState(() => LS.get("cw-pin", "")); // simple PIN for demo
    const [locked, setLocked] = useState(() => (pin ? true : false));
    const [twoFA, setTwoFA] = useState(() => LS.get("cw-2fa", false));
    const [prices, setPrices] = useState(null);
    const [loadingPrices, setLoadingPrices] = useState(false);

    // UI ephemeral
    const [showSend, setShowSend] = useState(false);
    const [showReceive, setShowReceive] = useState(false);
    const [showScanner, setShowScanner] = useState(false);
    const [showPinModal, setShowPinModal] = useState(false);
    const [qrDataUrl, setQrDataUrl] = useState("");
    const [securityNoticeDismissed, setSecurityNoticeDismissed] = useState(() => LS.get("cw-secDismiss", false));

    // Send form
    const [form, setForm] = useState({
      currency: selected,
      to: "",
      amount: "",
      note: "",
      require2FA: twoFA,
    });
    const [formError, setFormError] = useState("");

    // Filters
    const [filterCurrency, setFilterCurrency] = useState("all");
    const [filterType, setFilterType] = useState("all");

    // refs for scanner
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const scannerStreamRef = useRef(null);
    const scanActiveRef = useRef(false);

    // Map currency to coingecko ids
    const cgIds = { btc: "bitcoin", eth: "ethereum", usdt: "tether" };

    // Persist certain bits to localStorage
    useEffect(() => LS.set("cw-balances", balances), [balances]);
    useEffect(() => LS.set("cw-txs", txs), [txs]);
    useEffect(() => LS.set("cw-selected", selected), [selected]);
    useEffect(() => LS.set("cw-dark", dark), [dark]);
    useEffect(() => LS.set("cw-2fa", twoFA), [twoFA]);
    useEffect(() => LS.set("cw-pin", pin), [pin]);
    useEffect(() => LS.set("cw-secDismiss", securityNoticeDismissed), [securityNoticeDismissed]);

    // Apply dark mode class to body
    useEffect(() => {
      document.documentElement.classList.toggle("dark", dark);
    }, [dark]);

    // Fetch prices on mount and every 60s
    useEffect(() => {
      let mounted = true;
      async function updatePrices() {
        setLoadingPrices(true);
        const p = await fetchPrices(Object.values(cgIds));
        if (mounted && p) setPrices(p);
        setLoadingPrices(false);
      }
      updatePrices();
      const id = setInterval(updatePrices, 60000);
      return () => {
        mounted = false;
        clearInterval(id);
      };
    }, []);

    // helper: add transaction
    function addTx(tx) {
      setTxs((s) => {
        const next = [{ ...tx, id: uid("tx_"), date: nowISO() }, ...s];
        return next;
      });
    }

    // generate receive address (demo)
    function receiveAddress(currency) {
      return `${currency.toUpperCase()}_ADDR_${Math.abs(String(currency).split("").reduce((a, c) => (a << 5) - a + c.charCodeAt(0), 0)).toString(36).slice(0, 12)}`;
    }

    // Generate QR for receive address
    useEffect(() => {
      (async () => {
        if (showReceive) {
          const addr = receiveAddress(selected);
          const url = await generateQRDataURL(addr, 280);
          setQrDataUrl(url);
        } else {
          setQrDataUrl("");
        }
      })();
    }, [showReceive, selected]);

    // Simulated send: validate and trigger PIN/2FA
    function startSend() {
      setFormError("");
      const cur = form.currency || selected;
      const amt = Number(form.amount);
      if (!form.to || !form.to.trim()) {
        setFormError("Recipient address required.");
        return;
      }
      if (!amt || amt <= 0) {
        setFormError("Enter a valid amount.");
        return;
      }
      if ((balances[cur] || 0) < amt) {
        setFormError("Insufficient balance.");
        return;
      }
      // require PIN if set
      if (pin) {
        setShowPinModal(true);
      } else {
        confirmSend();
      }
    }

    // confirm send after PIN/2FA
    function confirmSend(enteredPin = "") {
      // if pin exists, verify
      if (pin) {
        if (enteredPin !== pin) {
          setFormError("Incorrect PIN.");
          return;
        }
      }
      // simulate 2FA check if required
      if (twoFA && form.require2FA) {
        // for demo, accept any 4+ digit "otp" provided in note field or just skip
        // (we don't have a separate OTP UI here)
      }
      // finalize transaction
      const tx = {
        type: "sent",
        currency: form.currency || selected,
        amount: Number(form.amount),
        to: form.to,
        note: form.note || "",
        status: "pending",
      };
      addTx(tx);
      // subtract balance
      setBalances((b) => ({ ...b, [tx.currency]: +( (b[tx.currency] || 0) - tx.amount ).toFixed(8) }));
      // clear form & close modal
      setForm({ currency: selected, to: "", amount: "", note: "", require2FA: twoFA });
      setShowSend(false);
      setShowPinModal(false);
      setFormError("");
    }

    // PIN set / clear
    function setNewPin(newPin) {
      if (!newPin || newPin.length < 4) return false;
      setPin(newPin);
      setLocked(true);
      return true;
    }
    function clearPin() {
      setPin("");
      setLocked(false);
    }

    // QR scanner start
    async function startScanner() {
      setFormError("");
      setShowScanner(true);
      scanActiveRef.current = true;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        scannerStreamRef.current = stream;
        video.srcObject = stream;
        await video.play();

        const ctx = canvas.getContext("2d");
        const tick = () => {
          if (!scanActiveRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            try {
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = window.jsQR ? window.jsQR(imageData.data, imageData.width, imageData.height) : null;
              if (code && code.data) {
                // found address — stop and fill form
                stopScanner();
                setForm((f) => ({ ...f, to: code.data }));
                setShowScanner(false);
                return;
              }
            } catch (e) {
              // ignore cross-origin issues or others
            }
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } catch (e) {
        setFormError("Camera access denied or not available.");
        stopScanner();
      }
    }
    function stopScanner() {
      scanActiveRef.current = false;
      const s = scannerStreamRef.current;
      if (s) {
        s.getTracks().forEach((t) => t.stop());
        scannerStreamRef.current = null;
      }
      const video = videoRef.current;
      if (video) video.srcObject = null;
      setShowScanner(false);
    }

    // Filters result
    const filteredTxs = useMemo(() => {
      return txs.filter((t) => {
        if (filterCurrency !== "all" && t.currency !== filterCurrency) return false;
        if (filterType !== "all" && t.type !== filterType) return false;
        return true;
      });
    }, [txs, filterCurrency, filterType]);

    // quick deposit (demo) to simulate incoming funds
    function demoReceive(currency, amount) {
      const tx = { type: "received", currency, amount: Number(amount), from: "demo", note: "Demo deposit", status: "confirmed" };
      addTx(tx);
      setBalances((b) => ({ ...b, [currency]: +(((b[currency] || 0) + Number(amount)).toFixed(8)) }));
    }

    // small helper to format currency with symbol & mapping
    const currencyMeta = { btc: { label: "BTC", name: "Bitcoin" }, eth: { label: "ETH", name: "Ethereum" }, usdt: { label: "USDT", name: "Tether" } };

    // UI
    return (
      <div className={`min-h-screen ${dark ? "bg-slate-900 text-slate-100" : "bg-slate-100 text-slate-900"} p-6`}>
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Panel: Overview */}
          <div className="lg:col-span-1 space-y-4">
            <div className={`p-4 rounded-2xl shadow ${dark ? "bg-slate-800" : "bg-white"}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold">MyCrypto</h2>
                  <div className="text-xs text-slate-400">Secure demo wallet</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className={`px-2 py-1 rounded ${dark ? "bg-slate-700" : "bg-slate-200"}`}
                    onClick={() => setDark((d) => !d)}
                    title="Toggle dark mode"
                  >
                    {dark ? "🌙" : "☀️"}
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-xs text-slate-400">Estimated portfolio value</div>
                <div className="text-2xl font-bold">
                  ${(() => {
                    if (!prices) {
                      // approximate if prices not available
                      const approx = (balances.btc * 60000 + balances.eth * 3000 + balances.usdt).toFixed(2);
                      return approx;
                    }
                    const btcUSD = prices.bitcoin?.usd || 0;
                    const ethUSD = prices.ethereum?.usd || 0;
                    const usd = (balances.btc * btcUSD + balances.eth * ethUSD + balances.usdt).toFixed(2);
                    return usd;
                  })()}
                </div>
                <div className="text-xs text-slate-400 mt-2">
                  Prices {loadingPrices ? "(loading...)" : "(live)"}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {["btc", "eth", "usdt"].map((c) => (
                    <div
                      key={c}
                      onClick={() => setSelected(c)}
                      className={`cursor-pointer p-2 rounded ${selected === c ? "bg-indigo-600 text-white" : dark ? "bg-slate-700 text-slate-200" : "bg-slate-50 text-slate-800"}`}
                    >
                      <div className="text-xs">{currencyMeta[c].label}</div>
                      <div className="text-sm font-semibold">
                        {balances[c] ?? 0}
                      </div>
                      <div className="text-xs text-slate-400">
                        ${((prices && prices[cgIds[c]]?.usd) || (c === "usdt" ? 1 : c === "btc" ? 60000 : 3000)).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex gap-2">
                  <button className="flex-1 px-3 py-2 rounded bg-indigo-600 text-white" onClick={() => { setShowSend(true); setForm((f) => ({ ...f, currency: selected })); }}>
                    Send
                  </button>
                  <button className={`px-3 py-2 rounded border ${dark ? "border-slate-600" : ""}`} onClick={() => { setShowReceive(true); }}>
                    Receive
                  </button>
                </div>

                <div className="flex gap-2 mt-2">
                  <button className="flex-1 px-3 py-2 rounded border" onClick={() => demoReceive(selected, (Math.random() * 0.2).toFixed(6))}>
                    Demo Receive
                  </button>
                  <button className="px-3 py-2 rounded border" onClick={() => { setShowSend(true); setForm((f) => ({ ...f, currency: selected })); }}>
                    Quick Send
                  </button>
                </div>
              </div>
            </div>

            {/* Security / PIN */}
            <div className={`p-4 rounded-2xl shadow ${dark ? "bg-slate-800" : "bg-white"}`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-400">Security</div>
                  <div className="font-semibold">{pin ? "PIN set" : "No PIN"}</div>
                </div>
                <div className="flex flex-col gap-2 items-end">
                  {!pin ? (
                    <button className="px-3 py-1 rounded bg-slate-200" onClick={() => {
                      const newPin = prompt("Create a numeric PIN (4+ digits) for demo:");
                      if (newPin && newPin.length >= 4) setNewPin(newPin);
                      else alert("PIN not set (must be 4+ digits).");
                    }}>
                      Set PIN
                    </button>
                  ) : (
                    <>
                      <button className="px-3 py-1 rounded bg-slate-200" onClick={() => {
                        const p = prompt("Enter current PIN to clear:");
                        if (p === pin) clearPin();
                        else alert("Incorrect PIN");
                      }}>
                        Clear PIN
                      </button>
                      <button className="px-3 py-1 rounded bg-slate-200" onClick={() => {
                        const p = prompt("Enter current PIN:");
                        if (p === pin) {
                          const q = prompt("Enter new PIN (4+ digits):");
                          if (q && q.length >= 4) setNewPin(q);
                          else alert("Invalid new PIN.");
                        } else alert("Incorrect PIN.");
                      }}>
                        Change PIN
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-3 text-xs text-slate-400">
                2FA: <strong>{twoFA ? "Enabled" : "Disabled"}</strong>
                <button className="ml-2 px-2 py-1 rounded border" onClick={() => setTwoFA((t) => !t)}>
                  Toggle
                </button>
              </div>
            </div>

            {/* Price refresh / small help */}
            <div className={`p-4 rounded-2xl shadow ${dark ? "bg-slate-800" : "bg-white"}`}>
              <div className="text-xs text-slate-400 mb-2">Price source: CoinGecko (public API)</div>
              <div className="flex gap-2">
                <button className="px-3 py-2 rounded border" onClick={async () => {
                  setLoadingPrices(true);
                  const p = await fetchPrices(Object.values(cgIds));
                  if (p) setPrices(p);
                  setLoadingPrices(false);
                }}>
                  Refresh Prices
                </button>
                <button className="px-3 py-2 rounded border" onClick={() => {
                  LS.set("cw-txs", []);
                  setTxs([]);
                }}>
                  Clear Tx History
                </button>
              </div>
            </div>
          </div>

          {/* Main: Transactions & Details */}
          <div className="lg:col-span-3 space-y-4">
            {/* Security notice */}
            {!securityNoticeDismissed && (
              <div className={`p-3 rounded-lg ${dark ? "bg-yellow-800 text-yellow-100" : "bg-yellow-100 text-yellow-800"}`}>
                <div className="flex justify-between items-center">
                  <div>
                    <strong>Security reminder:</strong> Never share your seed phrase or private keys. This demo does not store real keys.
                  </div>
                  <div className="flex gap-2">
                    <button className="px-2 py-1 border rounded" onClick={() => setSecurityNoticeDismissed(true)}>Dismiss</button>
                  </div>
                </div>
              </div>
            )}

            {/* Top controls */}
            <div className={`p-4 rounded-2xl shadow flex flex-col md:flex-row md:items-center md:justify-between ${dark ? "bg-slate-800" : "bg-white"}`}>
              <div className="flex items-center gap-3">
                <div className="text-sm font-semibold">Transactions</div>
                <select value={filterCurrency} onChange={(e) => setFilterCurrency(e.target.value)} className="p-2 border rounded">
                  <option value="all">All currencies</option>
                  <option value="btc">BTC</option>
                  <option value="eth">ETH</option>
                  <option value="usdt">USDT</option>
                </select>
                <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="p-2 border rounded">
                  <option value="all">All types</option>
                  <option value="sent">Sent</option>
                  <option value="received">Received</option>
                </select>
              </div>

              <div className="mt-3 md:mt-0 flex items-center gap-3">
                <div className="text-xs text-slate-400">Selected: <strong>{currencyMeta[selected].label}</strong></div>
                <div className="text-xs text-slate-400">Balance: <strong>{balances[selected] ?? 0}</strong></div>
                <div className="text-xs text-slate-400">Price: <strong>${(prices && prices[cgIds[selected]]?.usd) ?? (selected==="usdt"?1:(selected==="btc"?60000:3000))}</strong></div>
              </div>
            </div>

            {/* Transaction list */}
            <div className={`p-4 rounded-2xl shadow ${dark ? "bg-slate-800" : "bg-white"}`}>
              <div className="overflow-x-auto">
                <table className="w-full table-auto">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Currency</th>
                      <th className="px-3 py-2">Amount</th>
                      <th className="px-3 py-2">Counterparty</th>
                      <th className="px-3 py-2">Note</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTxs.length === 0 && (
                      <tr>
                        <td colSpan="7" className="px-3 py-6 text-center text-slate-400">No transactions</td>
                      </tr>
                    )}
                    {filteredTxs.map((t) => (
                      <tr key={t.id} className="border-t">
                        <td className="px-3 py-3">{t.type}</td>
                        <td className="px-3 py-3">{(t.currency || "").toUpperCase()}</td>
                        <td className="px-3 py-3 font-mono">{t.amount}</td>
                        <td className="px-3 py-3">{t.to || t.from || "-"}</td>
                        <td className="px-3 py-3">{t.note || "-"}</td>
                        <td className="px-3 py-3">{new Date(t.date).toLocaleString()}</td>
                        <td className="px-3 py-3">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Send modal */}
            {showSend && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className={`w-full max-w-2xl p-6 rounded-2xl ${dark ? "bg-slate-900 text-slate-100" : "bg-white text-slate-900"}`}>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-semibold">Send Funds</h3>
                    <div className="flex items-center gap-2">
                      <button className="px-3 py-1 rounded border" onClick={() => { setShowScanner(false); setShowSend(false); setFormError(""); }}>Close</button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs">Currency</label>
                      <select value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} className="w-full p-2 border rounded mt-1">
                        <option value="btc">BTC</option>
                        <option value="eth">ETH</option>
                        <option value="usdt">USDT</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs">Amount</label>
                      <input value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className="w-full p-2 border rounded mt-1" placeholder="0.00" />
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-xs">Recipient address</label>
                      <div className="flex gap-2 mt-1">
                        <input value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} className="flex-1 p-2 border rounded" placeholder="Paste address or scan QR" />
                        <button className="px-3 py-2 rounded border" onClick={() => { setShowScanner((s) => !s); if (!showScanner) startScanner(); else stopScanner(); }}>
                          {showScanner ? "Stop Scanner" : "Scan QR"}
                        </button>
                        <button className="px-3 py-2 rounded border" onClick={() => navigator.clipboard?.readText().then(txt => setForm(f=>({...f,to:txt}))).catch(()=>alert("Clipboard read not supported"))}>
                          Paste
                        </button>
                      </div>

                      {/* scanner preview */}
                      {showScanner && (
                        <div className="mt-3">
                          <video ref={videoRef} className="w-full rounded" playsInline muted style={{ maxHeight: 280 }}></video>
                          <canvas ref={canvasRef} style={{ display: "none" }} />
                          <div className="text-xs text-slate-400 mt-2">Point camera at QR with wallet address</div>
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-xs">Note (optional)</label>
                      <input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} className="w-full p-2 border rounded mt-1" placeholder="Memo or note" />
                    </div>

                    <div className="flex items-center gap-2 md:col-span-2">
                      <input id="req2fa" type="checkbox" checked={form.require2FA} onChange={() => setForm(f=>({...f,require2FA:!f.require2FA}))} />
                      <label htmlFor="req2fa" className="text-xs">Require 2FA (demo)</label>
                      <div className="ml-auto text-xs text-slate-400">Balance: {balances[form.currency] ?? 0}</div>
                    </div>

                    <div className="md:col-span-2 flex gap-2 justify-end">
                      <div className="text-red-600 mr-auto">{formError}</div>
                      <button className="px-4 py-2 rounded border" onClick={() => { setShowSend(false); setFormError(""); }}>Cancel</button>
                      <button className="px-4 py-2 rounded bg-indigo-600 text-white" onClick={startSend}>Continue</button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Receive modal */}
            {showReceive && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className={`w-full max-w-md p-6 rounded-2xl ${dark ? "bg-slate-900 text-slate-100" : "bg-white text-slate-900"}`}>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-semibold">Receive {currencyMeta[selected].label}</h3>
                    <div>
                      <button className="px-3 py-1 rounded border" onClick={() => setShowReceive(false)}>Close</button>
                    </div>
                  </div>
                  <div className="text-sm text-slate-400 mb-3">Share this address or show the QR code to the sender.</div>
                  <div className="p-3 bg-slate-50 rounded text-center">
                    <div className="font-mono text-sm break-all">{receiveAddress(selected)}</div>
                    <div className="mt-4">
                      {qrDataUrl ? <img src={qrDataUrl} alt="QR" className="mx-auto" /> : <div className="text-xs text-slate-400">QR unavailable</div>}
                    </div>
                    <div className="mt-3 flex gap-2 justify-center">
                      <button className="px-3 py-2 rounded border" onClick={() => navigator.clipboard?.writeText(receiveAddress(selected)).then(()=>alert("Address copied"))}>Copy</button>
                      <button className="px-3 py-2 rounded border" onClick={() => {
                        const w = window.open();
                        w.document.write(`<img src="${qrDataUrl}" /><p>${receiveAddress(selected)}</p>`);
                        w.print();
                        w.close();
                      }}>Print</button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PIN modal */}
            {showPinModal && (
              <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/40 p-4">
                <div className={`w-full max-w-sm p-6 rounded-2xl ${dark ? "bg-slate-900 text-slate-100" : "bg-white text-slate-900"}`}>
                  <h3 className="text-lg font-semibold mb-2">Enter PIN to confirm</h3>
                  <div className="text-xs text-slate-400 mb-3">PIN protection is optional and stored only in your browser (demo).</div>
                  <input id="pinInput" className="w-full p-2 border rounded mb-3" placeholder="Enter PIN" type="password" />
                  <div className="flex justify-end gap-2">
                    <button className="px-3 py-2 rounded border" onClick={() => { setShowPinModal(false); setFormError(""); }}>Cancel</button>
                    <button className="px-3 py-2 rounded bg-green-600 text-white" onClick={() => {
                      const val = document.getElementById("pinInput")?.value || "";
                      if (pin && val !== pin) {
                        setFormError("Incorrect PIN");
                        return;
                      }
                      // pass entered pin to confirmSend
                      confirmSend(val);
                    }}>Confirm</button>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    );
  }

  // Mount app
  function App() {
    return <CryptoWallet />;
  }
  ReactDOM.createRoot(document.getElementById("root")).render(<App />);

})();
