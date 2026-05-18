# scripts/pause.sh
#!/bin/bash
# Scales everything to 0 replicas — frees CPU/RAM, keeps data intact

kubectl scale deployment kubevision-backend -n kubevision --replicas=0
kubectl scale deployment coroot -n coroot --replicas=0
kubectl scale deployment coroot-node-agent -n coroot --replicas=0

# Scale down Prometheus stack (biggest RAM hog ~800MB)
kubectl scale deployment prometheus-kube-prometheus-operator -n monitoring --replicas=0
kubectl scale statefulset prometheus-kube-prometheus-stack-prometheus -n monitoring --replicas=0
kubectl scale statefulset alertmanager-kube-prometheus-stack-alertmanager -n monitoring --replicas=0

echo "KubeVision paused. ChromaDB data preserved on PVC."
echo "RAM freed: ~3-4GB"