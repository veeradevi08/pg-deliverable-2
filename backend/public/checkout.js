// public/checkout.js — Basic SDK
(function () {
  window.PaymentGateway = function (options) {
    this.key = options.key;
    this.orderId = options.orderId;
    this.onSuccess = options.onSuccess || function(){};
    this.onFailure = options.onFailure || function(){};
    this.onClose = options.onClose || function(){};

    this.open = function () {
      const modal = document.createElement('div');
      modal.innerHTML = `
        <div style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;">
          <div style="background:white;padding:20px;border-radius:8px;width:90%;max-width:400px;">
            <iframe src="http://localhost:3001/checkout?key=${this.key}&order_id=${this.orderId}" style="width:100%;height:500px;border:none;"></iframe>
            <button onclick="this.parentElement.parentElement.remove()" style="margin-top:10px;">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      window.addEventListener('message', (e) => {
        if (e.data.type === 'payment_success') this.onSuccess(e.data.data);
        if (e.data.type === 'payment_failed') this.onFailure(e.data.data);
        if (e.data.type === 'close') {
          this.onClose();
          modal.remove();
        }
      });
    };
  };
})();