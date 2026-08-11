"""
模拟机器人节点：订阅 /cmd_vel 速度指令，模拟运动学模型，
发布 /odom 里程计与 /battery_state 电池状态，供 Web 端联调测试。
"""

import math

import rclpy
from geometry_msgs.msg import Twist
from nav_msgs.msg import Odometry
from rclpy.node import Node
from sensor_msgs.msg import BatteryState


class RobotSimulator(Node):
    """纯数学模型的虚拟底盘，转发 /cmd_vel 并推算位姿与电量。

    无真实机器人时可用该节点验证 Web 页面、rosbridge 与 ROS graph 的
    完整通信链路，实现与真实底盘节点完全一致的话题接口。
    """

    def __init__(self):
        super().__init__('robot_simulator')
        # 订阅 /cmd_vel 速度指令（线速度 x/y、角速度 z）
        self.cmd_subscription = self.create_subscription(
            Twist, '/cmd_vel', self.command_callback, 10)
        # 发布 /odom 里程计与 /battery_state 电池状态
        self.odom_publisher = self.create_publisher(Odometry, '/odom', 10)
        self.battery_publisher = self.create_publisher(
            BatteryState, '/battery_state', 10)
        # 20 Hz 定时推进仿真状态
        self.timer = self.create_timer(0.05, self.update)

        # 位姿：位置 (x, y) 与朝向 yaw
        self.x = 0.0
        self.y = 0.0
        self.yaw = 0.0
        # 当前速度指令：前向/横向线速度与角速度
        self.linear_velocity = 0.0
        self.lateral_velocity = 0.0
        self.angular_velocity = 0.0
        # 电池初始电量 100%
        self.battery_percentage = 1.0
        self.last_update = self.get_clock().now()
        self.last_command = self.last_update
        self.get_logger().info(
            'Robot simulator started: /cmd_vel -> /odom, /battery_state')

    def command_callback(self, message):
        """接收速度指令并做限幅，防止异常值导致仿真发散。"""
        self.linear_velocity = max(-1.5, min(1.5, message.linear.x))
        self.lateral_velocity = max(-1.5, min(1.5, message.linear.y))
        self.angular_velocity = max(-2.5, min(2.5, message.angular.z))
        self.last_command = self.get_clock().now()

    def update(self):
        """以固定频率推进仿真：积分位姿、衰减电量并发布话题。"""
        now = self.get_clock().now()
        # 据上一帧与当前时刻计算步长（秒）
        dt = (now - self.last_update).nanoseconds / 1e9
        self.last_update = now

        # 超过 1 秒未收到速度指令则视为松手，自动停车
        if (now - self.last_command).nanoseconds > 1_000_000_000:
            self.linear_velocity = 0.0
            self.lateral_velocity = 0.0
            self.angular_velocity = 0.0

        self.yaw += self.angular_velocity * dt
        # Twist 线速度定义在 base_link 坐标系下，需先绕 yaw 旋转到 odom(world) 系，
        # 才能把坐标增量叠加到世界坐标 (x, y)。
        self.x += (
            self.linear_velocity * math.cos(self.yaw)
            - self.lateral_velocity * math.sin(self.yaw)
        ) * dt
        self.y += (
            self.linear_velocity * math.sin(self.yaw)
            + self.lateral_velocity * math.cos(self.yaw)
        ) * dt
        # 电量随运动消耗而下降，运动越快消耗越快，最低为 0
        self.battery_percentage = max(
            0.0,
            self.battery_percentage
            - (abs(self.linear_velocity) + abs(self.lateral_velocity)
               + abs(self.angular_velocity) * 0.2)
            * dt
            * 0.0005,
        )

        # 组装并发布 /odom 里程计消息
        odom = Odometry()
        odom.header.stamp = now.to_msg()
        odom.header.frame_id = 'odom'
        odom.child_frame_id = 'base_link'
        odom.pose.pose.position.x = self.x
        odom.pose.pose.position.y = self.y
        # 姿态用四元数表示，仅绕 Z 轴旋转，故只需设置 z/w 分量
        odom.pose.pose.orientation.z = math.sin(self.yaw / 2.0)
        odom.pose.pose.orientation.w = math.cos(self.yaw / 2.0)
        odom.twist.twist.linear.x = self.linear_velocity
        odom.twist.twist.linear.y = self.lateral_velocity
        odom.twist.twist.angular.z = self.angular_velocity
        self.odom_publisher.publish(odom)

        # 组装并发布 /battery_state 电池状态消息
        battery = BatteryState()
        battery.header.stamp = now.to_msg()
        battery.percentage = self.battery_percentage
        battery.voltage = 12.0 + self.battery_percentage * 0.6
        battery.power_supply_status = BatteryState.POWER_SUPPLY_STATUS_DISCHARGING
        battery.present = True
        self.battery_publisher.publish(battery)


def main(args=None):
    # 初始化 ROS2，进入自旋循环直到被中断
    rclpy.init(args=args)
    node = RobotSimulator()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == '__main__':
    main()
