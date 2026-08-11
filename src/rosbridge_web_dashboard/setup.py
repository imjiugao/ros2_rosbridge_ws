from glob import glob
from setuptools import find_packages, setup

package_name = 'rosbridge_web_dashboard'

setup(
    name=package_name,
    version='0.1.0',
    packages=find_packages(exclude=['test']),
    data_files=[
        ('share/ament_index/resource_index/packages', ['resource/' + package_name]),
        ('share/' + package_name, ['package.xml']),
        ('share/' + package_name + '/launch', glob('launch/*.launch.py')),
        ('share/' + package_name + '/web', glob('web/*')),
    ],
    install_requires=['setuptools'],
    zip_safe=True,
    maintainer='maintainer',
    maintainer_email='maintainer@example.com',
    description='ROS 2 rosbridge web dashboard and simulation node.',
    license='Apache-2.0',
    entry_points={
        'console_scripts': [
            'robot_simulator = rosbridge_web_dashboard.robot_simulator:main',
            'web_server = rosbridge_web_dashboard.web_server:main',
        ],
    },
)
