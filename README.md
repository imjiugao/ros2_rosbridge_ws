# ROS 2 Rosbridge Web Dashboard

该示例通过 `rosbridge_server` 将 ROS 2 topic 暴露为 WebSocket，浏览器使用
`roslibjs` 订阅机器人遥测数据并发布速度命令。

手机访问、每次开机启动、真实机器人接入和故障排查请参阅
[操作指南](操作指南.md)。

## 功能

- 订阅 `/odom`，显示位置、线速度、角速度和运动轨迹
- 订阅 `/battery_state`，显示电池电量
- 发布 `/cmd_vel`，支持按钮、键盘和触屏控制
- 独立手机双摇杆页面，同时控制机器人坐标系下的旋转和 360 度全向移动
- 附带模拟机器人节点，无真实机器人时也可直接验证通信
- 单条 launch 命令启动 rosbridge、模拟节点和 Web 服务

## 环境

适用于 ROS 2 Humble（Ubuntu 22.04）。安装 rosbridge：

```bash
sudo apt update
sudo apt install ros-humble-rosbridge-suite
```

如果使用其他 ROS 2 发行版，将 `humble` 替换为对应发行版名称。

## 构建与启动

```bash
cd /home/ubus/ros2_rosbridge_ws
source /opt/ros/humble/setup.bash
colcon build --symlink-install
source install/setup.bash
ros2 launch rosbridge_web_dashboard dashboard.launch.py
```

浏览器访问 <http://localhost:8080>，默认连接地址为
`ws://localhost:9090`，点击“连接”即可开始通信。

## 手机访问

手机和电脑需要连接同一个局域网。启动程序后，在电脑上查询局域网地址：

```bash
hostname -I
```

例如电脑地址为 `192.168.0.103`，手机浏览器访问：

```text
http://192.168.0.103:8080
```

页面会自动连接 `ws://192.168.0.103:9090`。如果电脑启用了 UFW，开放
Web 页面和 rosbridge 使用的端口：

```bash
sudo ufw allow 8080/tcp
sudo ufw allow 9090/tcp
```

不要将 8080 和 9090 端口直接映射到公网。手机无法访问时，先确认手机未使用
移动数据或访客 Wi-Fi，并尝试 `hostname -I` 输出中的其他 `192.168.*.*` 地址。

## 接入真实机器人

真实机器人需要提供以下标准 topic：

| Topic | 类型 | 方向 |
| --- | --- | --- |
| `/odom` | `nav_msgs/msg/Odometry` | Web 订阅 |
| `/battery_state` | `sensor_msgs/msg/BatteryState` | Web 订阅 |
| `/cmd_vel` | `geometry_msgs/msg/Twist` | Web 发布 |

接入真实底盘时，不启动示例的 `robot_simulator`，分别启动 rosbridge 和 Web 服务：

```bash
ros2 launch rosbridge_server rosbridge_websocket_launch.xml
ros2 run rosbridge_web_dashboard web_server
```

若浏览器和 ROS 主机不在同一台机器，将页面中的 WebSocket 地址改为
`ws://<ROS主机IP>:9090`，并确保主机防火墙允许 TCP 9090 端口。

> 安全提示：rosbridge 可以访问 ROS graph，不应将 9090 端口直接暴露到公网。
