// 双摇杆手柄页面（control.html）：适合手机触屏的全向移动控制。
// 左摇杆旋转（绕 Z 轴），右摇杆全向移动（base_link 系 x 前 / y 左）。
(() => {
  const $ = (selector) => document.querySelector(selector);
  const bridgeProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const bridgeUrl = `${bridgeProtocol}//${window.location.hostname}:9090`;
  let ros = null;
  let commandTopic = null;
  let connected = false;
  let publishTimer = null;
  // 归一化的指令 (-1~1)：x 前后、y 横移、yaw 旋转；乘以速度上限后发布
  const command = { x: 0, y: 0, yaw: 0 };
  const sticks = { rotation: null, move: null };

  $('#connect-button').addEventListener('click', () => {
    if (connected) { stopAll(); setTimeout(() => ros.close(), 75); return; }
    setConnection('offline', '连接中');
    ros = new ROSLIB.Ros({ url: bridgeUrl });
    ros.on('connection', () => { connected = true; setConnection('online', '已连接'); setupTopics(); });
    ros.on('error', () => setConnection('error', '连接失败'));
    ros.on('close', () => { connected = false; stopAll(); setConnection('offline', '未连接'); });
  });

  function setConnection(state, text) {
    const status = $('#connection-state');
    status.className = state;
    status.innerHTML = `<i></i>${text}`;
    $('#connect-button').textContent = state === 'online' ? '断开' : '连接';
  }

  function setupTopics() {
    // 创建 /cmd_vel 发布者，并订阅 /odom 显示实时速度
    commandTopic = new ROSLIB.Topic({ ros, name: '/cmd_vel', messageType: 'geometry_msgs/Twist' });
    new ROSLIB.Topic({ ros, name: '/odom', messageType: 'nav_msgs/Odometry', throttle_rate: 50 }).subscribe((message) => {
      $('#vx').textContent = Number(message.twist.twist.linear.x).toFixed(2);
      $('#vy').textContent = Number(message.twist.twist.linear.y).toFixed(2);
      $('#wz').textContent = Number(message.twist.twist.angular.z).toFixed(2);
    });
  }

  function publish() {
    if (!connected || !commandTopic) return;
    const linearMax = Number($('#speed').value);
    const angularMax = Number($('#turn-speed').value);
    commandTopic.publish(new ROSLIB.Message({
      // 速度均定义在 base_link 系：x 向前、y 向左、z 逆时针为正
      linear: { x: command.x * linearMax, y: command.y * linearMax, z: 0 },
      angular: { x: 0, y: 0, z: command.yaw * angularMax },
    }));
  }

  function startPublishing() {
    // 只要摇杆有输入就用固定周期持续发布指令
    if (!publishTimer) publishTimer = setInterval(publish, 50);
    publish();
    $('#command-state').textContent = '控制中';
  }

  function stopAll() {
    command.x = 0; command.y = 0; command.yaw = 0;
    Object.values(sticks).forEach((stick) => { if (stick) resetStick(stick); });
    publish();
    clearInterval(publishTimer); publishTimer = null;
    $('#command-state').textContent = '待命';
  }

  function resetStick(stick) {
    stick.x = 0; stick.y = 0;
    stick.knob.style.transform = 'translate(-50%, -50%)';
  }

  // 根据指针相对摇杆中心的偏移计算归一化指令
  function updateStick(stick, event) {
    const rect = stick.element.getBoundingClientRect();
    const radius = rect.width / 2;
    // 限制摇杆最大活动范围，防止指尖过界
    const maxDistance = radius * 0.69;
    let x = event.clientX - (rect.left + radius);
    let y = event.clientY - (rect.top + radius);
    const distance = Math.hypot(x, y);
    // 超出范围则按比例收缩到半径内
    if (distance > maxDistance) { x *= maxDistance / distance; y *= maxDistance / distance; }
    stick.x = x / maxDistance;
    stick.y = -y / maxDistance; // 屏幕 Y 向下为正，故取反
    const deadzone = 0.08; // 微小偏移忽略，避免抖动误触
    if (Math.hypot(stick.x, stick.y) < deadzone) { stick.x = 0; stick.y = 0; }
    stick.knob.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
    // 左摇杆左右拨动对应旋转；右摇杆上下=前后、左右=横移
    if (stick.kind === 'rotation') command.yaw = -stick.x;
    if (stick.kind === 'move') { command.x = stick.y; command.y = -stick.x; }
    startPublishing();
  }

  // 给一个摇杆元素绑定触摸/鼠标指针事件
  function bindStick(element, kind) {
    const stick = { element, kind, knob: element.querySelector('.stick-knob'), pointerId: null, x: 0, y: 0 };
    sticks[kind] = stick;
    element.addEventListener('pointerdown', (event) => {
      if (stick.pointerId !== null) return; // 忽略第二根手指
      stick.pointerId = event.pointerId;
      element.setPointerCapture(event.pointerId);
      updateStick(stick, event);
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId === stick.pointerId) updateStick(stick, event);
    });
    const release = (event) => {
      if (event.pointerId !== stick.pointerId) return;
      stick.pointerId = null;
      resetStick(stick);
      if (kind === 'rotation') command.yaw = 0;
      if (kind === 'move') { command.x = 0; command.y = 0; }
      publish();
      // 两个摇杆都归位后才停止周期发布
      if (!sticks.rotation.x && !sticks.rotation.y && !sticks.move.x && !sticks.move.y) {
        clearInterval(publishTimer); publishTimer = null;
        $('#command-state').textContent = '待命';
      }
    };
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
  }

  bindStick($('#rotation-stick'), 'rotation');
  bindStick($('#move-stick'), 'move');
  $('#stop-button').addEventListener('click', stopAll);
  $('#fullscreen-button').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn('Fullscreen is not available:', error);
    }
  });
  $('#speed').addEventListener('input', (event) => { $('#speed-value').textContent = `${Number(event.target.value).toFixed(2)} m/s`; });
  $('#turn-speed').addEventListener('input', (event) => { $('#turn-speed-value').textContent = `${Number(event.target.value).toFixed(2)} rad/s`; });
  // 页面失焦或切到后台时立即停车，防止机器人在视线外继续运动
  window.addEventListener('blur', stopAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
})();