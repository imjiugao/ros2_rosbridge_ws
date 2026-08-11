// 主控制台页面（index.html）：遥测显示、轨迹画布与方向按键/键盘控制
(() => {
  const $ = (selector) => document.querySelector(selector);
  const canvas = $('#trajectory-canvas');
  const context = canvas.getContext('2d');
  const trajectory = []; // 轨迹点列表 { x, y }，最多保留 3000 个点
  const pose = { x: 0, y: 0, yaw: 0 }; // 最近一帧的机器人位姿
  const rates = { odom: [], battery: [] }; // 滑动时间窗，用于统计话题频率
  let ros = null;
  let commandTopic = null;
  let commandTimer = null; // 按键持续按下时周期发布 /cmd_vel 的定时器
  let connected = false;
  let activeCommand = { linear: 0, angular: 0 }; // 当前按键方向（比例 -1~1）

  // 按页面协议自动选择 ws/wss，并默认连到当前主机的 9090 端口
  const bridgeProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  $('#bridge-url').value = `${bridgeProtocol}//${window.location.hostname}:9090`;

  const setConnection = (state, text) => {
    const element = $('#connection-state');
    element.className = `status ${state}`;
    element.innerHTML = `<i></i>${text}`;
    $('#connect-button').textContent = state === 'online' ? '断开' : '连接';
  };

  // 记录一条话题消息到达，用于计算实时频率与点亮呼吸灯
  const trackRate = (name) => {
    const now = performance.now();
    rates[name].push(now);
    // 只保留最近 1 秒内的时间戳
    rates[name] = rates[name].filter((time) => now - time <= 1000);
    $(`#${name}-pulse`).classList.add('active');
    $('#last-message').textContent = `最后更新 ${new Date().toLocaleTimeString()}`;
  };

  const connect = () => {
    // 已连接时点击按钮表示断开
    if (connected && ros) {
      ros.close();
      return;
    }

    setConnection('offline', '连接中');
    ros = new ROSLIB.Ros({ url: $('#bridge-url').value.trim() });
    ros.on('connection', () => {
      connected = true;
      setConnection('online', '已连接');
      setupTopics();
    });
    ros.on('error', () => setConnection('error', '连接失败'));
    ros.on('close', () => {
      connected = false;
      stopCommand();
      setConnection('offline', '未连接');
    });
  };

  // 连接建立后创建 /cmd_vel 发布者并订阅 /odom、/battery_state
  const setupTopics = () => {
    commandTopic = new ROSLIB.Topic({
      ros,
      name: '/cmd_vel',
      messageType: 'geometry_msgs/Twist',
    });

    new ROSLIB.Topic({
      ros,
      name: '/odom',
      messageType: 'nav_msgs/Odometry',
      throttle_rate: 50,
    }).subscribe((message) => {
      // 从四元数提取偏航角 yaw，并更新界面遥测数值
      const orientation = message.pose.pose.orientation;
      pose.x = message.pose.pose.position.x;
      pose.y = message.pose.pose.position.y;
      pose.yaw = Math.atan2(
        2 * (orientation.w * orientation.z + orientation.x * orientation.y),
        1 - 2 * (orientation.y ** 2 + orientation.z ** 2),
      );
      $('#x-value').textContent = pose.x.toFixed(2);
      $('#y-value').textContent = pose.y.toFixed(2);
      $('#linear-value').textContent = message.twist.twist.linear.x.toFixed(2);
      $('#angular-value').textContent = message.twist.twist.angular.z.toFixed(2);
      // 与上一个点距离足够远才追加，避免静止时画点堆积
      const last = trajectory.at(-1);
      if (!last || Math.hypot(pose.x - last.x, pose.y - last.y) > 0.015) {
        trajectory.push({ x: pose.x, y: pose.y });
        if (trajectory.length > 3000) trajectory.shift();
      }
      trackRate('odom');
      draw();
    });

    new ROSLIB.Topic({
      ros,
      name: '/battery_state',
      messageType: 'sensor_msgs/BatteryState',
      throttle_rate: 200,
    }).subscribe((message) => {
      // 电量归一化为百分比并更新进度条
      const percentage = Math.max(0, Math.min(100, message.percentage * 100));
      $('#battery-value').textContent = percentage.toFixed(0);
      $('#battery-fill').style.width = `${percentage}%`;
      trackRate('battery');
    });
  };

  const publishCommand = () => {
    if (!connected || !commandTopic) return;
    // 方向比例乘以用户设置的速度上限得到最终速度
    const linearSpeed = Number($('#linear-speed').value);
    const angularSpeed = Number($('#angular-speed').value);
    commandTopic.publish(new ROSLIB.Message({
      linear: { x: activeCommand.linear * linearSpeed, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: activeCommand.angular * angularSpeed },
    }));
    $('#cmd-pulse').classList.add('active');
  };

  // 按下方向按键：设置方向并开始周期发布，直到松开
  const startCommand = (linear, angular, button) => {
    activeCommand = { linear, angular };
    document.querySelectorAll('.drive-pad button').forEach((item) => item.classList.remove('active'));
    if (button) button.classList.add('active');
    $('#command-state').textContent = '发送中';
    publishCommand();
    clearInterval(commandTimer);
    commandTimer = setInterval(publishCommand, 100);
  };

  const stopCommand = () => {
    clearInterval(commandTimer);
    commandTimer = null;
    activeCommand = { linear: 0, angular: 0 };
    publishCommand(); // 发一帧零速指令，使机器人立即停下
    document.querySelectorAll('.drive-pad button').forEach((item) => item.classList.remove('active'));
    $('#command-state').textContent = '待命';
    setTimeout(() => $('#cmd-pulse').classList.remove('active'), 200);
  };

  const draw = () => {
    // 适配高清屏：画布物理像素与 CSS 尺寸保持一致
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== rect.width * ratio || canvas.height !== rect.height * ratio) {
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    const width = rect.width;
    const height = rect.height;
    // 以 1 米 = 屏幕短边 1/10 的比例缩放，机器人始终位于画面中心
    const scale = Math.min(width, height) / 10;
    const centerX = width / 2 - pose.x * scale;
    const centerY = height / 2 + pose.y * scale;

    // 清空并绘制深色背景与网格
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#13191b';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#263034';
    context.lineWidth = 1;
    for (let x = centerX % scale; x < width; x += scale) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke();
    }
    for (let y = centerY % scale; y < height; y += scale) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
    }

    // 绘制历史运动轨迹
    if (trajectory.length > 1) {
      context.beginPath();
      trajectory.forEach((point, index) => {
        const x = centerX + point.x * scale;
        const y = centerY - point.y * scale;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.strokeStyle = '#35d1c5';
      context.lineWidth = 2;
      context.stroke();
    }

    // 绘制机器人三角标识（按 yaw 方向旋转）
    const robotX = centerX + pose.x * scale;
    const robotY = centerY - pose.y * scale;
    context.save();
    context.translate(robotX, robotY);
    context.rotate(-pose.yaw);
    context.fillStyle = '#ffb84d';
    context.beginPath();
    context.moveTo(14, 0); context.lineTo(-10, -9); context.lineTo(-6, 0); context.lineTo(-10, 9); context.closePath();
    context.fill();
    context.restore();
  };

  $('#connect-button').addEventListener('click', connect);
  $('#clear-button').addEventListener('click', () => { trajectory.length = 0; draw(); });
  $('#stop-button').addEventListener('click', stopCommand);
  $('#emergency-button').addEventListener('click', stopCommand);
  // 方向按键：按下开始发指令，松开/移出按键则停止
  document.querySelectorAll('[data-linear]').forEach((button) => {
    const begin = (event) => {
      event.preventDefault();
      startCommand(Number(button.dataset.linear), Number(button.dataset.angular), button);
    };
    button.addEventListener('pointerdown', begin);
    button.addEventListener('pointerup', stopCommand);
    button.addEventListener('pointerleave', stopCommand);
    button.addEventListener('pointercancel', stopCommand);
  });

  // 键盘映射：WASD 与方向键，支持多键同时按下时以最后按键优先
  const keyCommands = {
    KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, 1], KeyD: [0, -1],
    ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, 1], ArrowRight: [0, -1],
  };
  const pressed = new Set();
  window.addEventListener('keydown', (event) => {
    if (event.target.matches('input') || event.repeat) return;
    if (event.code === 'Space') { event.preventDefault(); stopCommand(); return; }
    if (!keyCommands[event.code]) return;
    event.preventDefault();
    pressed.add(event.code);
    startCommand(...keyCommands[event.code]);
  });
  window.addEventListener('keyup', (event) => {
    if (!keyCommands[event.code]) return;
    pressed.delete(event.code);
    if (pressed.size === 0) stopCommand();
  });
  // 窗口失焦或缩放时自动停车 / 重绘
  window.addEventListener('blur', stopCommand);
  window.addEventListener('resize', draw);

  $('#linear-speed').addEventListener('input', (event) => {
    $('#linear-output').textContent = `${Number(event.target.value).toFixed(2)} m/s`;
  });
  $('#angular-speed').addEventListener('input', (event) => {
    $('#angular-output').textContent = `${Number(event.target.value).toFixed(2)} rad/s`;
  });
  // 每 500ms 刷新一次话题频率显示，超时未收到消息则熄灭指示灯
  setInterval(() => {
    const now = performance.now();
    ['odom', 'battery'].forEach((name) => {
      rates[name] = rates[name].filter((time) => now - time <= 1000);
      $(`#${name}-rate`).textContent = `${rates[name].length} Hz`;
      if (rates[name].length === 0) $(`#${name}-pulse`).classList.remove('active');
    });
  }, 500);

  draw();
})();
