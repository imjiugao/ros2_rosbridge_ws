"""启动文件：一条命令拉起整套联调环境。

依次启动 rosbridge_websocket (WebSocket 桥，9090 端口)、模拟机器人节点
(robot_simulator) 与 Web 静态服务 (web_server, 8080 端口)。
"""

from launch import LaunchDescription
from launch_ros.actions import Node


def generate_launch_description():
    return LaunchDescription([
        # rosbridge: 将 ROS 2 topic 桥接为 WebSocket，供浏览器上的 roslibjs 使用
        Node(
            package='rosbridge_server',
            executable='rosbridge_websocket',
            name='rosbridge_websocket',
            parameters=[{'port': 9090}],
            output='screen',
        ),
        # 模拟机器人: 订阅 /cmd_vel 并发布 /odom、/battery_state
        Node(
            package='rosbridge_web_dashboard',
            executable='robot_simulator',
            name='robot_simulator',
            output='screen',
        ),
        # Web 服务: 在 8080 端口托管控制台页面
        Node(
            package='rosbridge_web_dashboard',
            executable='web_server',
            name='dashboard_web_server',
            output='screen',
        ),
    ])