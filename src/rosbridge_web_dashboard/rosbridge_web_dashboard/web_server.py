"""Web 服务节点：在 8080 端口托管 Web 控制台的静态文件。

浏览器通过 http://<主机IP>:8080 访问页面，页面再经 rosbridge
(9090 端口) 与 ROS 图通信。
"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ament_index_python.packages import get_package_share_directory


def main():
    # Web 静态文件位于安装目录下的 web/，通过 ament index 定位
    web_directory = Path(
        get_package_share_directory('rosbridge_web_dashboard')) / 'web'
    # 创建指向该目录的 HTTP 处理器，供浏览器加载页面
    handler = partial(SimpleHTTPRequestHandler, directory=str(web_directory))
    # 绑定 0.0.0.0 使局域网内手机也能访问
    server = ThreadingHTTPServer(('0.0.0.0', 8080), handler)
    print('Web dashboard available at http://localhost:8080')
    try:
        # 持续提供页面服务，直到被 Ctrl-C 中断
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()