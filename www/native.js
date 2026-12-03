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

  // ---- アプリ内課金（消耗型：1000円分）----
  var storeReady = false, pendingResolve = null;
  function initStore() {
    var CdvPurchase = window.CdvPurchase;
    if (!CdvPurchase || storeReady) return;
    var store = CdvPurchase.store;
    var plat = CdvPurchase.Platform.APPLE_APPSTORE;
    store.register([{ id: PRODUCT_ID, type: CdvPurchase.ProductType.CONSUMABLE, platform: plat }]);
    store.when().approved(function (t) { t.finish(); })
      .finished(function () { if (pendingResolve) { var r = pendingResolve; pendingResolve = null; r(true); } });
    store.error(function () { if (pendingResolve) { var r = pendingResolve; pendingResolve = null; r(false); } });
    store.initialize([plat]).then(function () { storeReady = true; });
  }
  document.addEventListener('deviceready', initStore, false);
  setTimeout(initStore, 1500);

  window.__purchaseYen = function () {
    return new Promise(function (resolve) {
      var CdvPurchase = window.CdvPurchase;
      if (!CdvPurchase) return resolve(false);
      var store = CdvPurchase.store;
      var p = store.get(PRODUCT_ID, CdvPurchase.Platform.APPLE_APPSTORE);
      var offer = p && p.getOffer();
      if (!offer) return resolve(false);
      pendingResolve = resolve;
      offer.order().then(function (err) {
        if (err) { pendingResolve = null; resolve(false); }
      });
    });
  };
  window.__restorePurchases = function () {
    var CdvPurchase = window.CdvPurchase;
    return CdvPurchase ? CdvPurchase.store.restorePurchases().then(function () { return 0; }) : Promise.resolve(0);
  };
})();
