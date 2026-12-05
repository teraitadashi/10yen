/* iOS(Capacitor)専用: 全画面広告(AdMob リワード)とアプリ内課金(StoreKit 2)。ブラウザでは何もしない。 */
(function () {
  var cap = window.Capacitor;
  if (!(cap && cap.isNativePlatform && cap.isNativePlatform())) return;
  var P = cap.Plugins || {};
  // 本番では AdMob の広告ユニットIDに置き換える（下はGoogle公式テストID）
  var REWARD_AD_UNIT_ID = 'ca-app-pub-3940256099942544/1712485313';
  var PRODUCT_ID = 'jp.teraitadashi.dagashiya10yen.yen1000';
  var AdMob = P.AdMob;
  var NP = P.NativePurchases;

  function msg(e) { return (e && (e.message || e.code || e.errorMessage)) ? String(e.message || e.code || e.errorMessage) : String(e); }
  window.__lastAdError = '';

  // ---- 広告（AdMob リワード）----
  var initP = null;
  function initAds() {
    if (!initP) {
      initP = AdMob.initialize({ initializeForTesting: false })
        .catch(function (e) { window.__lastAdError = 'init:' + msg(e); })
        .then(function () {
          if (AdMob.requestTrackingAuthorization) {
            return AdMob.requestTrackingAuthorization().catch(function () {});
          }
        });
    }
    return initP;
  }
  if (AdMob) {
    initAds(); // 起動時に先に初期化
    window.__showRewardedOrInterstitial = function () {
      window.__lastAdError = '';
      return initAds().then(function () {
        return new Promise(function (resolve) {
          var rewarded = false, done = false, handles = [];
          function finish(v, why) {
            if (done) return; done = true;
            if (!v && why) window.__lastAdError = why;
            handles.forEach(function (h) { try { h.remove(); } catch (e) {} });
            resolve(v);
          }
          // v9 は addListener がハンドルを同期で返す（旧版は Promise）。両方に対応する
          function on(ev, fn) { return Promise.resolve(AdMob.addListener(ev, fn)).then(function (h) { handles.push(h); }); }
          Promise.all([
            on('onRewardedVideoAdReward', function () { rewarded = true; }),
            on('onRewardedVideoAdDismissed', function () { finish(rewarded, ''); }),
            on('onRewardedVideoAdFailedToLoad', function (e) { finish(false, 'load:' + msg(e)); }),
            on('onRewardedVideoAdFailedToShow', function (e) { finish(false, 'show:' + msg(e)); })
          ]).then(function () {
            return AdMob.prepareRewardVideoAd({ adId: REWARD_AD_UNIT_ID });
          }).then(function () {
            return AdMob.showRewardVideoAd();
          }).catch(function (e) { finish(false, 'prepare:' + msg(e)); });
          setTimeout(function () { finish(rewarded, 'timeout'); }, 120000);
        });
      }).catch(function (e) { window.__lastAdError = 'init2:' + msg(e); return false; });
    };
  }

  // ---- アプリ内課金（消耗型：1000円分）: @capgo/native-purchases（StoreKit 2）----
  window.__purchaseYen = function () {
    if (!NP) { window.__lastAdError = 'no-iap-plugin'; return Promise.resolve(false); }
    return NP.purchaseProduct({ productIdentifier: PRODUCT_ID, productType: 'inapp', quantity: 1 })
      .then(function (t) { return !!(t && t.transactionId !== undefined); })
      .catch(function (e) { window.__lastAdError = 'iap:' + msg(e); return false; });
  };
  window.__restorePurchases = function () {
    if (!NP) return Promise.resolve(0);
    return NP.restorePurchases().then(function () { return 0; }).catch(function () { return 0; });
  };
})();
