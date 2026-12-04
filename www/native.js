/* iOS(Capacitor)専用: 全画面広告(AdMob リワード)とアプリ内課金(StoreKit)。ブラウザでは何もしない。 */
(function () {
  var cap = window.Capacitor;
  if (!(cap && cap.isNativePlatform && cap.isNativePlatform())) return;
  var P = cap.Plugins || {};
  // 本番では AdMob の広告ユニットIDに置き換える（下はGoogle公式テストID）
  var REWARD_AD_UNIT_ID = 'ca-app-pub-3940256099942544/1712485313';
  var PRODUCT_ID = 'jp.teraitadashi.dagashiya10yen.yen1000';
  var AdMob = P.AdMob;

  if (AdMob) {
    AdMob.initialize({ initializeForTesting: false }).then(function () {
      return AdMob.requestTrackingAuthorization ? AdMob.requestTrackingAuthorization().catch(function () {}) : null;
    }).then(function () { window.__ADMOB_READY = true; }).catch(function () { window.__ADMOB_READY = true; });

    window.__showRewardedOrInterstitial = function () {
      return new Promise(function (resolve) {
        var rewarded = false, done = false, handles = [];
        function finish(v) {
          if (done) return; done = true;
          handles.forEach(function (h) { try { h.remove(); } catch (e) {} });
          resolve(v);
        }
        function on(ev, fn) { AdMob.addListener(ev, fn).then(function (h) { handles.push(h); }); }
        on('onRewardedVideoAdReward', function () { rewarded = true; });
        on('onRewardedVideoAdDismissed', function () { finish(rewarded); });
        on('onRewardedVideoAdFailedToLoad', function () { finish(false); });
        on('onRewardedVideoAdFailedToShow', function () { finish(false); });
        AdMob.prepareRewardVideoAd({ adId: REWARD_AD_UNIT_ID }).then(function () {
          return AdMob.showRewardVideoAd();
        }).catch(function () { finish(false); });
        setTimeout(function () { finish(rewarded); }, 120000);
      });
    };
  }

  // ---- アプリ内課金（消耗型：1000円分）: @capgo/native-purchases（Capacitor対応・StoreKit 2）----
  var NP = P.NativePurchases;
  window.__purchaseYen = function () {
    if (!NP) return Promise.resolve(false);
    return NP.purchaseProduct({ productIdentifier: PRODUCT_ID, productType: 'inapp', quantity: 1 })
      .then(function (t) { return !!(t && (t.transactionId || t.transactionId === '')); })
      .catch(function () { return false; }); // キャンセル・失敗は false（所持金は増やさない）
  };
  window.__restorePurchases = function () {
    if (!NP) return Promise.resolve(0);
    return NP.restorePurchases().then(function () { return 0; }).catch(function () { return 0; });
  };
})();
